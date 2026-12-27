"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PlusIcon, TrashIcon, XIcon } from "@/components/dashboard/icons";
import type { ExpenseCategory, OperatingExpense } from "@/server/store/operatingExpenses";

const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  luong: "Lương",
  thue_kho: "Thuê kho",
  dien_nuoc: "Điện nước",
  xang_xe: "Xăng xe",
  khac: "Khác",
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

type FormState = { date: string; category: ExpenseCategory; amount: string; note: string };
const emptyForm: FormState = { date: todayIso(), category: "luong", amount: "", note: "" };

function vnd(n: number) {
  return `${n.toLocaleString("vi-VN")}₫`;
}

export default function ChiPhiVanHanhPage() {
  const [expenses, setExpenses] = useState<OperatingExpense[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/operating-expenses?months=12");
    if (res.status === 403) {
      setForbidden(true);
      setLoading(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setExpenses(data.expenses ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timeout = setTimeout(load, 0);
    return () => clearTimeout(timeout);
  }, [load]);

  function openCreate() {
    setForm({ ...emptyForm, date: todayIso() });
    setError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/operating-expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        date: form.date,
        category: form.category,
        amount: Number(form.amount),
        note: form.note || undefined,
      }),
    });

    setSubmitting(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.message ?? "Có lỗi xảy ra.");
      return;
    }
    setModalOpen(false);
    await load();
  }

  async function handleDelete(id: string) {
    if (!confirm("Xoá dòng chi phí này?")) return;
    await fetch(`/api/operating-expenses/${id}`, { method: "DELETE" });
    await load();
  }

  const tongChiPhi = expenses.reduce((s, e) => s + e.amount, 0);

  if (forbidden) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.12] bg-white/[0.02] px-6 py-16 text-center">
        <h3 className="text-sm font-semibold text-zinc-200">Không có quyền truy cập</h3>
        <p className="mt-1 max-w-sm text-xs text-zinc-500">Chỉ tài khoản Admin mới xem được chi phí vận hành.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold">Chi phí vận hành</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Lương, thuê kho, điện nước, xăng xe... — để tính lãi ròng đúng, không chỉ lãi gộp.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-black transition-transform hover:-translate-y-0.5"
        >
          <PlusIcon className="h-4 w-4" />
          Thêm chi phí
        </button>
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
        <p className="text-xs font-semibold text-zinc-500 uppercase">Tổng 12 tháng gần nhất</p>
        <p className="mt-1 text-2xl font-bold">{vnd(tongChiPhi)}</p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                <th className="px-5 py-3 font-medium">Ngày</th>
                <th className="px-5 py-3 font-medium">Loại</th>
                <th className="px-5 py-3 font-medium">Số tiền</th>
                <th className="px-5 py-3 font-medium">Ghi chú</th>
                <th className="px-5 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {!loading && expenses.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-zinc-500">
                    Chưa có khoản chi phí nào.
                  </td>
                </tr>
              )}
              {expenses.map((e) => (
                <tr key={e.id} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-5 py-3 text-zinc-400">{new Date(e.date).toLocaleDateString("vi-VN")}</td>
                  <td className="px-5 py-3">
                    <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-semibold text-zinc-300">
                      {CATEGORY_LABELS[e.category as ExpenseCategory]}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-medium">{vnd(e.amount)}</td>
                  <td className="px-5 py-3 text-zinc-400">{e.note || "—"}</td>
                  <td className="px-5 py-3">
                    <button
                      onClick={() => handleDelete(e.id)}
                      className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                      title="Xoá"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-white/[0.08] bg-zinc-950 p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold">Thêm chi phí</h2>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-zinc-400 hover:text-white">
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">{error}</p>}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-400">Ngày</label>
                  <input
                    required
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-400">Loại</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as ExpenseCategory }))}
                    className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-400">Số tiền (₫)</label>
                <input
                  required
                  type="number"
                  min="1"
                  value={form.amount}
                  onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-400">Ghi chú (tuỳ chọn)</label>
                <input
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
                {submitting ? "Đang lưu..." : "Lưu chi phí"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
