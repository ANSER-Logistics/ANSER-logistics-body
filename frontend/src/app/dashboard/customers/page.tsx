"use client";

import DashboardDialog from "@/components/dashboard/DashboardDialog";
import { useDirectory } from "@/app/dashboard/useDirectory";
import { FormEvent, useState } from "react";
import DienTuHoaDon from "@/components/dashboard/DienTuHoaDon";
import { EditIcon, PlusIcon, TrashIcon, XIcon } from "@/components/dashboard/icons";
import { kiemMaSoThue } from "@/lib/maSoThue";
import type { CustomerWithStats } from "@/server/store/customers";

function customerType(invoiceCount: number) {
  return invoiceCount === 0 ? "Khách hàng mới" : "Khách hàng cũ";
}

const typeStyles: Record<string, string> = {
  "Khách hàng mới": "bg-sky-500/15 text-sky-400",
  "Khách hàng cũ": "bg-emerald-500/15 text-emerald-400",
};

function formatVnd(value: number) {
  return `${value.toLocaleString("vi-VN")}₫`;
}

type FormState = {
  name: string;
  taxCode: string;
  phone: string;
  email: string;
  address: string;
  note: string;
};
const emptyForm: FormState = { name: "", taxCode: "", phone: "", email: "", address: "", note: "" };

export default function CustomersPage() {
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [original, setOriginal] = useState<CustomerWithStats | null>(null);
  const editingId = original?.id;
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [canhBao, setCanhBao] = useState<string | null>(null);
  const mst = kiemMaSoThue(form.taxCode);

  const { rows: customers, loading, error: listError, load } = useDirectory<CustomerWithStats>("customers", search);

  function openCreate() {
    setOriginal(null);
    setForm(emptyForm);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(customer: CustomerWithStats) {
    setOriginal(customer);
    setForm({
      name: customer.name,
      taxCode: customer.taxCode ?? "",
      phone: customer.phone ?? "",
      email: customer.email ?? "",
      address: customer.address ?? "",
      note: customer.note ?? "",
    });
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    const payload: Record<string, unknown> = {};
    const expected: Record<string, string | null> = {};
    for (const key of Object.keys(emptyForm) as (keyof FormState)[]) {
      const value = key === "taxCode" ? form[key].trim() : form[key];
      if (original) {
        const before = original[key];
        if (value === (key === "taxCode" ? before?.trim() : before) || (!value && !before)) continue;
        expected[key] = before;
      }
      payload[key] = value || (key === "name" ? "" : null);
    }
    if (original) payload.expected = expected;

    try {
      const res = await fetch(editingId ? `/api/customers/${editingId}` : "/api/customers", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Có lỗi xảy ra.");
        return;
      }
      setCanhBao(data.warning ?? null);

      setModalOpen(false);
      load();
    } catch {
      setError("Mất kết nối. Kiểm tra danh sách trước khi gửi lại để tránh lưu trùng.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Xoá khách hàng này? Lịch sử hoá đơn cũ vẫn được giữ lại.")) return;
    await fetch(`/api/customers/${id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold">Khách hàng</h1>
          <p className="mt-1 text-sm text-zinc-400">Quản lý khách hàng mới và cũ, theo dõi lịch sử mua hàng.</p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-black transition-transform hover:-translate-y-0.5"
        >
          <PlusIcon className="h-4 w-4" />
          Thêm khách hàng
        </button>
      </div>

      {canhBao && (
        <p className="flex items-start justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-4 text-sm text-amber-300">
          <span>Đã lưu. {canhBao}</span>
          <button type="button" onClick={() => setCanhBao(null)} className="font-semibold">
            Đóng
          </button>
        </p>
      )}

      <input
        aria-label="Tìm khách hàng theo tên, số điện thoại hoặc mã số thuế"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Tìm theo tên, số điện thoại, mã số thuế..."
        className="w-full max-w-sm rounded-xl border border-white/[0.08] bg-black/30 px-4 py-2.5 text-sm outline-none focus:border-sky-500"
      />

      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
        {listError && (
          <p role="alert" className="text-red-400">
            {listError}{" "}
            <button type="button" onClick={load} className="underline">
              Thử lại
            </button>
          </p>
        )}
        {loading && <p role="status">Đang tải danh sách…</p>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                <th className="px-5 py-3 font-medium">Tên khách hàng</th>
                <th className="px-5 py-3 font-medium">Liên hệ</th>
                <th className="px-5 py-3 font-medium">Số đơn hàng</th>
                <th className="px-5 py-3 font-medium">Tổng chi tiêu</th>
                <th className="px-5 py-3 font-medium">Loại</th>
                <th className="px-5 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {!loading && !listError && customers.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-zinc-500">
                    Chưa có khách hàng nào.
                  </td>
                </tr>
              )}
              {customers.map((c) => {
                const type = customerType(c.invoiceCount);
                return (
                  <tr key={c.id} className="border-b border-white/[0.05] last:border-0">
                    <td className="px-5 py-3 font-medium">
                      {c.name}
                      {c.taxCode ? (
                        <span className="block font-mono text-xs font-normal text-zinc-500">MST {c.taxCode}</span>
                      ) : null}
                    </td>
                    <td className="px-5 py-3 text-zinc-400">
                      {c.phone || "—"}
                      {c.email ? ` · ${c.email}` : ""}
                    </td>
                    <td className="px-5 py-3 text-zinc-400">{c.invoiceCount}</td>
                    <td className="px-5 py-3 text-zinc-400">{formatVnd(c.totalSpent)}</td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${typeStyles[type]}`}>
                        {type}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEdit(c)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                          title="Sửa"
                        >
                          <EditIcon className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(c.id)}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                          title="Xoá"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <DashboardDialog titleId="customers0-title" busy={submitting} onDismiss={() => setModalOpen(false)}>
          <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-white/[0.08] bg-zinc-950 p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 id="customers0-title" className="text-lg font-bold">
                {editingId ? "Sửa khách hàng" : "Thêm khách hàng"}
              </h2>
              <button
                aria-label="Đóng"
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:text-white"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <fieldset disabled={submitting} className="flex flex-col gap-4">
                {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{error}</p>}

                <DienTuHoaDon dangCo={form} dien={(moi) => setForm((f) => ({ ...f, ...moi }))} />

                <div>
                  <label htmlFor="customers-1" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                    Tên khách hàng
                  </label>
                  <input
                    id="customers-1"
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label htmlFor="mst" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                    Mã số thuế (tuỳ chọn)
                  </label>
                  <input
                    id="mst"
                    inputMode="numeric"
                    value={form.taxCode}
                    onChange={(e) => setForm((f) => ({ ...f, taxCode: e.target.value }))}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  />
                  {mst.chuan ? (
                    <p
                      className={`mt-1.5 text-xs ${
                        mst.hopLe === false ? "text-red-400" : mst.hopLe ? "text-emerald-400" : "text-amber-300"
                      }`}
                    >
                      {mst.hopLe ? "Đúng số kiểm tra (chưa tra xem doanh nghiệp còn hoạt động)." : mst.lyDo}
                    </p>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="customers-2" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                      Số điện thoại
                    </label>
                    <input
                      id="customers-2"
                      value={form.phone}
                      onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                      className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="customers-3" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                      Email
                    </label>
                    <input
                      id="customers-3"
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="customers-4" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                    Địa chỉ (tuỳ chọn)
                  </label>
                  <input
                    id="customers-4"
                    value={form.address}
                    onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label htmlFor="customers-5" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                    Ghi chú (tuỳ chọn)
                  </label>
                  <input
                    id="customers-5"
                    value={form.note}
                    onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-black transition-transform hover:-translate-y-0.5 disabled:opacity-60"
                >
                  {submitting ? "Đang lưu..." : editingId ? "Lưu thay đổi" : "Tạo khách hàng"}
                </button>
              </fieldset>
            </form>
          </div>
        </DashboardDialog>
      )}
    </div>
  );
}
