"use client";

import { profileChanges } from "@/lib/profileChanges";
import { useCallback, useEffect, useState } from "react";

type CompanySettings = {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  taxCode: string | null;
  currency: string;
};

const emptyForm: CompanySettings = { name: "", address: "", phone: "", email: "", taxCode: "", currency: "VND" };

function companyForm(s: CompanySettings): CompanySettings {
  return {
    name: s.name,
    address: s.address ?? "",
    phone: s.phone ?? "",
    email: s.email ?? "",
    taxCode: s.taxCode ?? "",
    currency: s.currency,
  };
}

export default function SettingsPage() {
  const [form, setForm] = useState<CompanySettings>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [original, setOriginal] = useState<CompanySettings | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/company", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const { settings } = await res.json();
      if (typeof settings?.name !== "string") throw new Error();
      setOriginal(settings);
      setForm(companyForm(settings));
    } catch {
      setError("Không tải được thông tin doanh nghiệp.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(load, 0);
    return () => clearTimeout(timeout);
  }, [load]);

  function showToast(message: string) {
    setToast(message);
    setTimeout(() => setToast(null), 3000);
  }

  async function handleSave() {
    if (!original || saving) return;
    setSaving(true);
    setError(null);
    setToast(null);
    try {
      const res = await fetch("/api/settings/company", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profileChanges(form, original)),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message ?? "Không lưu được thông tin doanh nghiệp.");
        return;
      }
      if (typeof data.settings?.name !== "string") throw new Error();
      setOriginal(data.settings);
      setForm((current) => {
        const next = companyForm(data.settings);
        // Phần vừa gõ sau khi gửi vẫn là bản nháp.
        for (const key of Object.keys(form) as (keyof CompanySettings)[]) {
          if (current[key] !== form[key]) Object.assign(next, { [key]: current[key] });
        }
        return next;
      });
      showToast("Đã lưu thông tin đã gửi.");
    } catch {
      setError("Chưa xác nhận được kết quả lưu. Kiểm tra kết nối rồi thử lại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">
        Trang chủ <span className="mx-1.5">›</span> <span className="text-zinc-300">Cài đặt</span>
      </div>

      <div>
        <h1 className="text-2xl font-bold">Cài đặt</h1>
        <p className="mt-1 text-sm text-zinc-500">Thông tin doanh nghiệp hiển thị trên hoá đơn và báo cáo.</p>
      </div>

      <div className="max-w-xl rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6">
        <h3 className="mb-4 text-sm font-semibold text-zinc-200">Thông tin doanh nghiệp</h3>

        {loading ? (
          <p className="text-sm text-zinc-500">Đang tải...</p>
        ) : !original ? (
          <p role="alert">
            {error}{" "}
            <button type="button" className="underline" onClick={load}>
              Thử lại
            </button>
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {error && (
              <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {error}
              </p>
            )}

            <div>
              <label htmlFor="settings-1" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                Tên doanh nghiệp
              </label>
              <input
                id="settings-1"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="VD: Công ty TNHH ANSER"
                className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label htmlFor="settings-2" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                Địa chỉ
              </label>
              <input
                id="settings-2"
                value={form.address ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="Số nhà, đường, quận/huyện, tỉnh/thành"
                className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="settings-3" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  Số điện thoại
                </label>
                <input
                  id="settings-3"
                  value={form.phone ?? ""}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label htmlFor="settings-4" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  Email
                </label>
                <input
                  id="settings-4"
                  type="email"
                  value={form.email ?? ""}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="settings-5" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  Mã số thuế
                </label>
                <input
                  id="settings-5"
                  value={form.taxCode ?? ""}
                  onChange={(e) => setForm((f) => ({ ...f, taxCode: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label htmlFor="settings-6" className="mb-1.5 block text-xs font-semibold text-zinc-400">
                  Đơn vị tiền tệ
                </label>
                <select
                  id="settings-6"
                  value={form.currency}
                  onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                  className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
                >
                  <option value="VND">VND</option>
                </select>
              </div>
            </div>

            <button
              onClick={handleSave}
              disabled={saving}
              className="mt-2 self-start rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-black transition-transform hover:-translate-y-0.5 disabled:opacity-60"
            >
              {saving ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed right-6 bottom-6 z-50 max-w-xs rounded-xl border border-white/[0.08] bg-zinc-900 px-4 py-3 text-sm text-zinc-200 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
