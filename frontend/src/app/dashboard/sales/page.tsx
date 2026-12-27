"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { PlusIcon, TrashIcon, TruckIcon } from "@/components/dashboard/icons";
import LichSuHoaDon from "@/components/dashboard/LichSuHoaDon";
import NutBieuMau from "@/components/dashboard/NutBieuMau";
import { salesLineTotal, validSalesQuantity } from "@/lib/salesQuantity";
import { congNgay, ngayCuaVN } from "@/lib/ngayVN";
import type { CustomerWithStats } from "@/server/store/customers";
import type { Product } from "@/server/store/products";
import type { SalesInvoice } from "@/server/store/sales";
import type { Warehouse } from "@/server/store/warehouses";

function formatVnd(value: number) {
  return `${value.toLocaleString("vi-VN")}₫`;
}

type ItemRow = { productId: string; quantity: string };

export default function SalesPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [customers, setCustomers] = useState<CustomerWithStats[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [note, setNote] = useState("");
  const [hanTra, setHanTra] = useState("");
  const [items, setItems] = useState<ItemRow[]>([{ productId: "", quantity: "1" }]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Tăng sau mỗi hoá đơn mới để bảng lịch sử đọc lại.
  const [soHoaDonMoi, setSoHoaDonMoi] = useState(0);

  const [saved, setSaved] = useState(false);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [recent, setRecent] = useState<"loading" | "ok" | "failed">("loading");
  const requestId = useRef(0);
  const loadRecent = useCallback(async () => {
    const id = ++requestId.current;
    setRecent("loading");
    try {
      const res = await fetch("/api/sales/invoices?limit=10", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!Array.isArray(data.invoices)) throw new Error();
      if (id === requestId.current) {
        setInvoices(data.invoices);
        setRecent("ok");
      }
    } catch {
      if (id === requestId.current) setRecent("failed");
    }
  }, []);
  const loadCatalog = useCallback(async () => {
    const [productsRes, customersRes, warehousesRes] = await Promise.all([
      fetch("/api/products"),

      fetch("/api/customers"),
      fetch("/api/warehouses"),
    ]);
    if (!productsRes.ok || !customersRes.ok || !warehousesRes.ok) throw new Error();
    const productsData = await productsRes.json();

    const customersData = await customersRes.json();
    const warehousesData = await warehousesRes.json();
    const nextProducts: Product[] = productsData.products ?? [];
    setProducts(nextProducts);

    setCustomers(customersData.customers ?? []);
    setWarehouses(warehousesData.warehouses ?? []);
    setItems((rows) =>
      rows.map((row) =>
        nextProducts.some((p) => p.id === row.productId) ? row : { ...row, productId: nextProducts[0]?.id ?? "" },
      ),
    );
  }, []);

  const load = useCallback(async () => {
    await Promise.all([
      loadRecent(),
      loadCatalog().then(
        () => setCatalogFailed(false),
        () => setCatalogFailed(true),
      ),
    ]);
  }, [loadRecent, loadCatalog]);

  useEffect(() => {
    const timeout = setTimeout(load, 0);
    return () => clearTimeout(timeout);
  }, [load]);

  function priceOf(productId: string) {
    return products.find((p) => p.id === productId)?.price ?? 0;
  }

  function warehouseName(productId: string) {
    const product = products.find((p) => p.id === productId);
    return warehouses.find((w) => w.id === product?.warehouseId)?.name;
  }

  const total = items.reduce(
    (sum, row) =>
      sum + (validSalesQuantity(row.quantity) ? salesLineTotal(priceOf(row.productId), Number(row.quantity)) : 0),
    0,
  );

  // Nút tải Word nằm ngoài luồng submit nên trình duyệt không tự kiểm tra từng ô.
  const invalidQuoteRow = items.findIndex(
    (row) => !row.productId || !/^\d{1,11}(?:\.\d{1,3})?$/.test(row.quantity.trim()) || Number(row.quantity) <= 0,
  );

  function updateItem(index: number, patch: Partial<ItemRow>) {
    setItems((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addItem() {
    setItems((rows) => [...rows, { productId: products[0]?.id ?? "", quantity: "1" }]);
  }

  function removeItem(index: number) {
    setItems((rows) => rows.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSaved(false);
    if (!customerId && !customerName.trim()) {
      setError("Nhập tên khách hàng trước khi lập hoá đơn.");
      return;
    }
    setSubmitting(true);
    try {
      await saveInvoice();
    } catch {
      setError("Mất kết nối. Kiểm tra lịch sử hoá đơn trước khi gửi lại.");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveInvoice() {
    setError(null);

    const res = await fetch("/api/sales/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customerId || undefined,
        customerName: customerId ? undefined : customerName.trim(),
        note: note || undefined,
        dueDate: hanTra || undefined,
        items: items
          .filter((row) => row.productId && Number(row.quantity) > 0)
          .map((row) => ({ productId: row.productId, quantity: Number(row.quantity) })),
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.message ?? "Có lỗi xảy ra.");
      return;
    }

    setSaved(true);
    setCustomerId("");
    setCustomerName("");
    setNote("");
    setHanTra("");
    setItems([{ productId: products[0]?.id ?? "", quantity: "1" }]);
    setSoHoaDonMoi((n) => n + 1);
    await load();
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Bán hàng</h1>
        <p className="mt-1 text-sm text-zinc-400">Tạo hoá đơn bán hàng — tự động trừ tồn kho và ghi nhận doanh thu.</p>
      </div>

      {saved && (
        <p role="status" className="text-sm text-emerald-400">
          Đã lưu hoá đơn.
        </p>
      )}
      {catalogFailed && (
        <p role="alert">
          Không tải được dữ liệu bán hàng.{" "}
          <button type="button" onClick={load} className="underline">
            Tải lại dữ liệu
          </button>
        </p>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <fieldset
          disabled={submitting || catalogFailed}
          className="min-w-0 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 lg:col-span-2"
        >
          <h3 className="mb-4 text-sm font-semibold text-zinc-200">Tạo hoá đơn</h3>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{error}</p>}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <label htmlFor="sales-1" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  Khách hàng
                </label>
                <select
                  id="sales-1"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                >
                  <option value="">— Khách vãng lai (nhập tên) —</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.phone ? ` · ${c.phone}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              {!customerId && (
                <div>
                  <label htmlFor="sales-2" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                    Tên khách vãng lai
                  </label>
                  <input
                    id="sales-2"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  />
                </div>
              )}
            </div>

            <div>
              <label htmlFor="sales-3" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                Ghi chú (tuỳ chọn)
              </label>
              <input
                id="sales-3"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
              />
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-zinc-400">
                Hạn thanh toán (bỏ trống nếu không ghi nợ)
                <input
                  type="date"
                  min={ngayCuaVN(new Date())}
                  value={hanTra}
                  onChange={(e) => setHanTra(e.target.value)}
                  className="max-w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                />
              </label>
              {[7, 15, 30].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setHanTra(congNgay(ngayCuaVN(new Date()), n))}
                  className="max-w-full rounded-xl border border-white/[0.08] px-3 py-2.5 text-xs font-semibold text-zinc-300 hover:bg-white/[0.05]"
                >
                  {n} ngày
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-zinc-400">Sản phẩm</span>
              {items.map((row, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto] items-center gap-2 xl:flex">
                  <select
                    aria-label={`Sản phẩm dòng ${i + 1}`}
                    required
                    value={row.productId}
                    onChange={(e) => updateItem(i, { productId: e.target.value })}
                    className="col-span-2 w-full min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.name} · {warehouseName(p.id) ?? "?"} ({formatVnd(p.price)}, tồn: {p.stock}{" "}
                        {p.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    type="number"
                    min={0.001}
                    step={0.001}
                    aria-label={`Số lượng dòng ${i + 1}`}
                    value={row.quantity}
                    onChange={(e) => updateItem(i, { quantity: e.target.value })}
                    className="min-w-0 w-full xl:w-24 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    aria-label={`Xoá dòng ${i + 1}`}
                    onClick={() => removeItem(i)}
                    disabled={items.length === 1}
                    className="rounded-lg p-2 text-zinc-400 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-30"
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={addItem}
                className="flex w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-sky-400 hover:bg-sky-500/10"
              >
                <PlusIcon className="h-3.5 w-3.5" />
                Thêm dòng
              </button>
            </div>

            <div className="flex items-center justify-between border-t border-white/[0.08] pt-4">
              <span className="text-sm text-zinc-400">Tổng cộng</span>
              <span className="text-lg font-bold text-emerald-400">{formatVnd(total)}</span>
            </div>

            {/* Báo giá lấy đúng các dòng đang chọn, không lập hoá đơn, không trừ kho. */}
            {invalidQuoteRow >= 0 && (
              <p role="alert" className="text-sm text-red-400">
                Dòng {invalidQuoteRow + 1}: chọn sản phẩm và nhập số lượng dương, tối đa 11 chữ số nguyên và 3 chữ số lẻ
                trước khi tải báo giá.
              </p>
            )}
            <NutBieuMau
              nhan="Tải báo giá (.docx) từ các dòng trên"
              khoa={
                invalidQuoteRow >= 0 || !items.length || (!customerId && !customerName.trim()) || products.length === 0
              }
              yeuCau={() => ({
                mau: "bao_gia",
                customerId: customerId || undefined,
                customerName: customerId ? undefined : customerName,
                items: items.map((row) => ({
                  productId: row.productId,
                  quantity: Number(row.quantity),
                  expectedUnitPrice: priceOf(row.productId),
                })),
              })}
            />

            <button
              type="submit"
              disabled={submitting || (!customerId && !customerName.trim()) || products.length === 0}
              className="rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-black transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            >
              {submitting ? "Đang xử lý..." : "Tạo hoá đơn"}
            </button>
          </form>
        </fieldset>

        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
          <div className="border-b border-white/[0.08] p-5">
            <h3 className="text-sm font-semibold text-zinc-200">Hoá đơn gần đây</h3>
          </div>
          <div className="flex flex-col gap-3 p-5">
            {recent === "failed" && (
              <p role="alert" className="text-sm text-amber-300">
                Không tải được hoá đơn gần đây.{" "}
                <button type="button" className="underline" onClick={loadRecent}>
                  Thử lại
                </button>
              </p>
            )}
            {recent === "loading" && <p>Đang tải hoá đơn…</p>}
            {recent === "ok" && invoices.length === 0 && <p className="text-sm text-zinc-500">Chưa có hoá đơn nào.</p>}
            {recent === "ok" &&
              invoices.map((inv) => (
                <div key={inv.id} className="flex items-center gap-3 rounded-xl bg-black/30 p-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                    <TruckIcon className="h-4 w-4" />
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium">{inv.customerName}</p>
                    <p className="text-xs text-zinc-500">{new Date(inv.createdAt).toLocaleString("vi-VN")}</p>
                  </div>
                  <p className="text-sm font-semibold text-emerald-400">{formatVnd(inv.total)}</p>
                </div>
              ))}
          </div>
        </div>
      </div>

      <LichSuHoaDon khoaTaiLai={soHoaDonMoi} />
    </div>
  );
}
