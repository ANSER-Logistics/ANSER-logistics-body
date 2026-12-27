"use client";

import DashboardDialog from "@/components/dashboard/DashboardDialog";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "@/components/dashboard/icons";
import InventoryAuditPanel from "@/components/dashboard/InventoryAuditPanel";
import LichSuPhieu from "@/components/dashboard/LichSuPhieu";
import WarehouseSwitcher from "@/components/dashboard/WarehouseSwitcher";
import type { TransactionType } from "@/server/store/inventory";
import type { Product } from "@/server/store/products";
import type { Warehouse } from "@/server/store/warehouses";

type FormState = {
  type: TransactionType;
  productId: string;
  quantity: string;
  /** Chuỗi rỗng = CHƯA BIẾT giá vốn. Không được biến thành 0 khi gửi đi. */
  unitCost: string;
  counterparty: string;
  note: string;
};

const emptyForm: FormState = {
  type: "import",
  productId: "",
  quantity: "1",
  unitCost: "",
  counterparty: "",
  note: "",
};

const vnd = (n: number) => n.toLocaleString("vi-VN");

function productStatus(stock: number) {
  if (stock <= 0) return "Hết hàng";
  if (stock < 20) return "Sắp hết";
  return "Còn hàng";
}

const statusStyles: Record<string, string> = {
  "Còn hàng": "bg-emerald-500/15 text-emerald-400",
  "Sắp hết": "bg-amber-500/15 text-amber-400",
  "Hết hàng": "bg-red-500/15 text-red-400",
};

type Tab = "stock" | "history" | "audit";

export default function InventoryPage() {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selectedWarehouseIds, setSelectedWarehouseIds] = useState<string[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  // Tăng sau mỗi phiếu mới để bảng lịch sử đọc lại.
  const [soPhieuMoi, setSoPhieuMoi] = useState(0);
  const [tab, setTab] = useState<Tab>("stock");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const revision = useRef(0);
  const [loadError, setLoadError] = useState(false);
  function changeWarehouses(ids: string[]) {
    revision.current++;
    setProducts([]);
    setLoadError(false);
    setForm(emptyForm);
    setSelectedWarehouseIds(ids);
  }

  const [warehouseStatus, setWarehouseStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    (async () => {
      try {
        const res = await fetch("/api/warehouses", { signal });
        if (!res.ok) throw new Error();
        const { warehouses: list } = await res.json();
        if (!Array.isArray(list)) throw new Error();
        if (signal.aborted) return;
        setWarehouses(list);
        changeWarehouses(list.map((w: Warehouse) => w.id));
        setWarehouseStatus("ready");
      } catch {
        if (!signal.aborted) setWarehouseStatus("error");
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  const load = useCallback(async () => {
    if (selectedWarehouseIds.length === 0) return;
    const request = ++revision.current;
    setLoadError(false);
    setProducts([]);
    try {
      const res = await fetch(`/api/products?warehouseIds=${selectedWarehouseIds.join(",")}`);
      if (!res.ok) throw new Error("Không tải được sản phẩm");
      const data = await res.json();
      if (request !== revision.current) return;
      const visible: Product[] = data.products.filter((p: Product) => selectedWarehouseIds.includes(p.warehouseId));
      setProducts(visible);
      setForm({ ...emptyForm, productId: visible[0]?.id ?? "" });
    } catch {
      if (request === revision.current) setLoadError(true);
    }
  }, [selectedWarehouseIds]);

  useEffect(() => {
    const timeout = setTimeout(load, 0);
    return () => clearTimeout(timeout);
  }, [load]);

  function handleWarehouseCreated(warehouse: Warehouse) {
    setWarehouses((prev) => [...prev, warehouse]);
  }

  function handleWarehouseUpdated(warehouse: Warehouse) {
    setWarehouses((prev) => prev.map((w) => (w.id === warehouse.id ? warehouse : w)));
  }

  function warehouseName(id: string) {
    return warehouses.find((w) => w.id === id)?.name ?? "—";
  }

  function openCreate() {
    setError(null);
    setModalOpen(true);
  }

  function sendTransaction(expectedWarehouseId: string) {
    return fetch("/api/inventory/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: form.type,
        productId: form.productId,
        expectedWarehouseId,
        quantity: form.quantity,
        // Chỉ phiếu nhập mới mang giá vốn. Bỏ trống -> null (chưa biết), KHÔNG
        // phải 0 — 0 nghĩa là hàng không tốn đồng nào, đẩy lãi gộp lên 100%.
        unitCost: form.type === "import" && form.unitCost.trim() !== "" ? Number(form.unitCost) : null,
        counterparty: form.counterparty || undefined,
        note: form.note || undefined,
      }),
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const selected = products.find((p) => p.id === form.productId && selectedWarehouseIds.includes(p.warehouseId));
    if (!selected) {
      setError("Chọn lại sản phẩm thuộc kho hiện tại.");
      return;
    }
    setSubmitting(true);
    try {
      setError(null);

      const res = await sendTransaction(selected.warehouseId);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? "Có lỗi xảy ra.");
        return;
      }

      setForm((f) => ({ ...f, quantity: "1", unitCost: "", counterparty: "", note: "" }));
      setModalOpen(false);
      setSoPhieuMoi((n) => n + 1);
      await load();
    } catch {
      setError("Mất kết nối. Kiểm tra lịch sử phiếu trước khi gửi lại để tránh ghi trùng.");
    } finally {
      setSubmitting(false);
    }
  }

  if (warehouseStatus === "loading") return <p role="status">Đang tải danh sách kho…</p>;
  if (warehouseStatus === "error")
    return (
      <p role="alert">
        Không tải được danh sách kho.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => {
            setWarehouseStatus("loading");
            setAttempt((n) => n + 1);
          }}
        >
          Thử lại
        </button>
      </p>
    );

  return (
    <div className="flex flex-col gap-6">
      {loadError && (
        <p role="alert">
          Chưa tải được sản phẩm.{" "}
          <button type="button" onClick={load}>
            Thử lại
          </button>
        </p>
      )}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold">Quản lý kho</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Tồn kho chỉ đổi qua phiếu nhập/xuất bên dưới — không sửa tay được, luôn khớp với lịch sử giao dịch.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <WarehouseSwitcher
            warehouses={warehouses}
            selectedIds={selectedWarehouseIds}
            onChange={changeWarehouses}
            onWarehouseCreated={handleWarehouseCreated}
            onWarehouseUpdated={handleWarehouseUpdated}
          />
          <button
            disabled={!products.length || submitting}
            onClick={openCreate}
            className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-black transition-transform hover:-translate-y-0.5"
          >
            <PlusIcon className="h-4 w-4" />
            Tạo phiếu
          </button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-white/[0.08]">
        <button
          type="button"
          onClick={() => setTab("stock")}
          className={`px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "stock" ? "border-b-2 border-sky-500 text-white" : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          Tồn kho hiện tại
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={`px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "history" ? "border-b-2 border-sky-500 text-white" : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          Lịch sử giao dịch
        </button>
        <button
          type="button"
          onClick={() => setTab("audit")}
          className={`px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "audit" ? "border-b-2 border-sky-500 text-white" : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          Kiểm sổ từ Excel
        </button>
      </div>

      {tab === "audit" ? (
        <InventoryAuditPanel />
      ) : tab === "stock" ? (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-zinc-500">
            Số liệu tự tính từ lịch sử phiếu — chỉ xem, không sửa trực tiếp được ở bảng này.
          </p>
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                    <th className="px-5 py-3 font-medium">Mã SP</th>
                    <th className="px-5 py-3 font-medium">Tên sản phẩm</th>
                    <th className="px-5 py-3 font-medium">Kho</th>
                    <th className="px-5 py-3 font-medium">Tồn kho</th>
                    <th className="px-5 py-3 font-medium">Giá vốn</th>
                    <th className="px-5 py-3 font-medium">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {products.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-zinc-500">
                        Chưa có sản phẩm nào trong (các) kho đang chọn.
                      </td>
                    </tr>
                  )}
                  {products.map((p) => {
                    const status = productStatus(p.stock);
                    return (
                      <tr key={p.id} className="border-b border-white/[0.05] last:border-0">
                        <td className="px-5 py-3 font-mono text-xs text-zinc-400">{p.code}</td>
                        <td className="px-5 py-3 font-medium">{p.name}</td>
                        <td className="px-5 py-3 text-zinc-400">{warehouseName(p.warehouseId)}</td>
                        <td className="px-5 py-3 text-zinc-400">
                          {p.stock} {p.unit}
                        </td>
                        {/* "Chưa có" phải trông KHÁC HẲN số 0 — nhìn nhầm hai thứ
                          này là hiểu sai toàn bộ báo cáo lãi lỗ. */}
                        <td className="px-5 py-3 text-zinc-400">
                          {p.cost === null || p.cost === undefined ? (
                            <span className="text-amber-500/80" title="Chưa nhập giá vốn — khác với giá vốn bằng 0">
                              chưa có
                            </span>
                          ) : (
                            `${vnd(p.cost)} ₫`
                          )}
                        </td>
                        <td className="px-5 py-3">
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[status]}`}>
                            {status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : selectedWarehouseIds.length > 0 ? (
        <LichSuPhieu warehouseIds={selectedWarehouseIds} khoaTaiLai={soPhieuMoi} />
      ) : (
        <p className="text-sm text-zinc-500">Chọn ít nhất một kho để xem lịch sử.</p>
      )}

      {modalOpen && (
        <DashboardDialog
          titleId="inventory-title"
          busy={submitting}
          onDismiss={() => {
            setForm({ ...emptyForm, productId: products[0]?.id ?? "" });
            setModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-zinc-950 p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 id="inventory-title" className="text-lg font-bold">
                Tạo phiếu
              </h2>
              <button
                disabled={submitting}
                aria-label="Đóng phiếu"
                onClick={() => {
                  setForm({ ...emptyForm, productId: products[0]?.id ?? "" });
                  setModalOpen(false);
                }}
                className="rounded-lg p-1 text-zinc-400 hover:text-white"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{error}</p>}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, type: "import" }))}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                    form.type === "import" ? "bg-sky-500/20 text-sky-400" : "bg-white/[0.05] text-zinc-400"
                  }`}
                >
                  <ArrowDownIcon className="h-4 w-4" />
                  Nhập kho
                </button>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, type: "export" }))}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                    form.type === "export" ? "bg-violet-600/20 text-violet-400" : "bg-white/[0.05] text-zinc-400"
                  }`}
                >
                  <ArrowUpIcon className="h-4 w-4" />
                  Xuất kho
                </button>
              </div>

              <div>
                <label htmlFor="inventory-1" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  Sản phẩm
                </label>
                <select
                  id="inventory-1"
                  required
                  value={form.productId}
                  onChange={(e) => setForm({ ...emptyForm, type: form.type, productId: e.target.value })}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {warehouseName(p.warehouseId)} · {p.code} · {p.name} (tồn: {p.stock} {p.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="inventory-2" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  Số lượng
                </label>
                <input
                  id="inventory-2"
                  required
                  type="number"
                  min={0.001}
                  step={0.001}
                  max={99999999999.999}
                  value={form.quantity}
                  onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                />
              </div>

              {form.type === "import" && (
                <div>
                  <label htmlFor="inventory-3" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                    Đơn giá nhập (VND/đơn vị) — tuỳ chọn
                  </label>
                  <input
                    id="inventory-3"
                    type="number"
                    min={0}
                    step={1}
                    placeholder="Bỏ trống nếu chưa biết"
                    value={form.unitCost}
                    onChange={(e) => setForm((f) => ({ ...f, unitCost: e.target.value }))}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  />
                  <p className="mt-1.5 text-xs text-zinc-500">
                    Đây là giá vốn. Ghi càng đủ thì báo cáo lãi lỗ càng đáng tin — bỏ trống thì phần doanh thu của mặt
                    hàng này bị loại khỏi phép tính lãi thay vì bị coi là lãi 100%.
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="inventory-4" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  {form.type === "import" ? "Nhà cung cấp" : "Khách hàng"} (tuỳ chọn)
                </label>
                <input
                  id="inventory-4"
                  value={form.counterparty}
                  onChange={(e) => setForm((f) => ({ ...f, counterparty: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label htmlFor="inventory-5" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  Ghi chú (tuỳ chọn)
                </label>
                <input
                  id="inventory-5"
                  value={form.note}
                  onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !form.productId}
                className="mt-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-black transition-transform hover:-translate-y-0.5 disabled:opacity-60"
              >
                {submitting ? "Đang xử lý..." : "Tạo phiếu"}
              </button>
            </form>
          </div>
        </DashboardDialog>
      )}
    </div>
  );
}
