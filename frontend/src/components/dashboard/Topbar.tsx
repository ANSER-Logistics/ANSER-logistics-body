"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RECEIVABLES_CHANGED } from "@/lib/receivablesEvents";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BellIcon, ChevronDownIcon, SearchIcon } from "@/components/dashboard/icons";
import BrainChat from "./BrainChat";
import Sidebar from "./Sidebar";
import ProfileModal from "@/components/dashboard/ProfileModal";

type PublicUser = { firstName: string; lastName: string; email: string; phone: string | null; role?: string };

export default function Topbar({ laAdmin = false, demo = false }: { laAdmin?: boolean; demo?: boolean } = {}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    if (!navOpen) return;
    const desktop = window.matchMedia("(min-width: 40rem)");
    const close = () => drawer.current?.close();
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, [navOpen]);
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const account = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    function outside(e: Event) {
      if (e.target instanceof Node && !account.current?.contains(e.target)) setMenuOpen(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        accountButton.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);
  const [profileOpen, setProfileOpen] = useState(false);
  const [tuKhoa, setTuKhoa] = useState("");
  // `null` = chưa biết (đang tải hoặc lỗi): không hiện số, cũng không giả là 0.
  const [quaHan, setQuaHan] = useState<number | null>(null);
  const trang = usePathname();

  useEffect(() => {
    let request: AbortController | undefined;
    async function refresh() {
      request?.abort();
      const current = new AbortController();
      request = current;
      setQuaHan(null);
      try {
        const r = await fetch("/api/receivables?chiDem=1", { cache: "no-store", signal: current.signal });
        if (!r.ok) return;
        const d = await r.json();
        if (!current.signal.aborted) setQuaHan(d.summary?.overdue?.count ?? null);
      } catch {
        // Chưa đọc được số mới, tiếp tục ẩn huy hiệu.
      }
    }
    const timer = setTimeout(refresh, 0);
    window.addEventListener(RECEIVABLES_CHANGED, refresh);
    return () => {
      clearTimeout(timer);
      request?.abort();
      window.removeEventListener(RECEIVABLES_CHANGED, refresh);
    };
  }, [trang]);

  const [loadFailed, setLoadFailed] = useState(false);
  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (!data?.user) throw new Error();
      setUser(data.user);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(load, 0);
    return () => clearTimeout(timeout);
  }, [load]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  const initial = user ? user.firstName.charAt(0).toUpperCase() : "?";
  const fullName = user ? `${user.firstName} ${user.lastName}` : loadFailed ? "Lỗi tải hồ sơ" : "Đang tải...";

  return (
    <>
      <header className="relative z-30 max-md:px-2 max-md:gap-1 flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#030305]/70 px-6 py-4 backdrop-blur-xl">
        <button
          type="button"
          aria-label="Mở menu"
          aria-haspopup="dialog"
          aria-controls="mobile-nav"
          aria-expanded={navOpen}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-white/10 sm:hidden"
          onClick={() => {
            drawer.current?.showModal();
            setNavOpen(true);
          }}
        >
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        <BrainChat />
        <form
          role="search"
          className="relative min-w-0 flex-1 sm:max-w-xs"
          onSubmit={(e) => {
            e.preventDefault();
            const q = tuKhoa.trim();
            if (q) router.push(`/dashboard/products?q=${encodeURIComponent(q)}`);
          }}
        >
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={tuKhoa}
            onChange={(e) => setTuKhoa(e.target.value)}
            aria-label="Tìm sản phẩm"
            placeholder="Tìm sản phẩm"
            className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] py-2 pl-9 pr-3 text-sm text-white placeholder-zinc-500 outline-none focus:border-sky-500"
          />
        </form>

        <div className="flex items-center gap-1 sm:gap-4">
          <Link
            href="/dashboard/receivables"
            aria-label={quaHan ? `${quaHan} hoá đơn quá hạn thanh toán` : "Công nợ phải thu"}
            title={quaHan ? `${quaHan} hoá đơn quá hạn thanh toán` : "Công nợ phải thu"}
            className="relative rounded-full p-2 text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <BellIcon className="h-5 w-5" />
            {quaHan ? (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-red-500 px-1 text-center text-[10px] leading-4 font-bold text-white">
                {quaHan > 99 ? "99+" : quaHan}
              </span>
            ) : null}
          </Link>

          <div className="relative" ref={account}>
            <button
              ref={accountButton}
              type="button"
              aria-label="Menu tài khoản"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-white/[0.06]"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-sky-500 text-sm font-bold">
                {initial}
              </div>
              <div className="hidden text-left md:block">
                <p className="text-sm font-semibold">{fullName}</p>
                <p className="text-xs text-zinc-500">
                  {user?.role ? (user.role === "admin" ? "Quản trị viên" : "Nhân viên") : ""}
                </p>
              </div>
              <ChevronDownIcon className="h-4 w-4 text-zinc-500 max-sm:hidden" />
            </button>

            {menuOpen && (
              <>
                <div className="absolute right-0 z-50 mt-2 w-48 rounded-xl border border-white/[0.08] bg-zinc-950 p-1.5 shadow-xl">
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      setProfileOpen(true);
                    }}
                    className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                  >
                    Hồ sơ của tôi
                  </button>
                  <button
                    onClick={handleLogout}
                    className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm text-red-400 hover:bg-red-500/10"
                  >
                    Đăng xuất
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>
      <dialog
        ref={drawer}
        id="mobile-nav"
        aria-label="Điều hướng"
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[90vw] overflow-y-auto overscroll-contain bg-zinc-950 p-0 text-white backdrop:bg-black/60"
        onClose={() => setNavOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        {navOpen && <Sidebar demo={demo} laAdmin={laAdmin} onClose={() => drawer.current?.close()} />}
      </dialog>

      {profileOpen && !user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div role="dialog" aria-label="Hồ sơ của tôi" className="rounded-xl bg-zinc-950 p-6 text-sm text-white">
            <p role="status">{loadFailed ? "Không tải được hồ sơ." : "Đang tải hồ sơ..."}</p>
            <div className="mt-4 flex gap-4">
              {loadFailed && (
                <button type="button" onClick={load}>
                  Tải lại hồ sơ
                </button>
              )}
              <button type="button" onClick={() => setProfileOpen(false)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
      {profileOpen && user && (
        <ProfileModal user={user} onClose={() => setProfileOpen(false)} onUpdated={(u) => setUser(u)} />
      )}
    </>
  );
}
