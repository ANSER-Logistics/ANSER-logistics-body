"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import TrangThaiAI from "@/components/dashboard/TrangThaiAI";
import {
  AlertTriangleIcon,
  BellIcon,
  BoltIcon,
  BookIcon,
  BoxIcon,
  ChartIcon,
  HomeIcon,
  ReceiptIcon,
  SettingsIcon,
  StaffIcon,
  UsersIcon,
  WarehouseIcon,
} from "@/components/dashboard/icons";

const navItems = [
  { label: "Trang chủ", icon: HomeIcon, href: "/dashboard" },
  { label: "Sản phẩm", icon: BoxIcon, href: "/dashboard/products" },
  { label: "Quản lý kho", icon: WarehouseIcon, href: "/dashboard/inventory" },
  { label: "Hoá đơn điện tử", icon: WarehouseIcon, href: "/dashboard/einvoice" },
  { label: "Bán hàng", icon: ReceiptIcon, href: "/dashboard/sales" },
  { label: "Công nợ", icon: ReceiptIcon, href: "/dashboard/receivables" },
  { label: "Khách hàng", icon: UsersIcon, href: "/dashboard/customers" },
  // Đặt ngay dưới Khách hàng: cả hai nói về cùng một nhóm người, chỉ khác câu
  // hỏi — "họ là ai" và "họ đang giữ bao nhiêu tiền của mình".
  { label: "Dòng tiền", icon: ChartIcon, href: "/dashboard/cashflow" },
  { label: "So giá nhà xe", icon: ChartIcon, href: "/dashboard/freight-rates" },
  { label: "Cảnh báo sổ sách", icon: AlertTriangleIcon, href: "/dashboard/audit" },
  { label: "Tài liệu", icon: ReceiptIcon, href: "/dashboard/documents" },
  { label: "Hạn & văn bản", icon: BellIcon, href: "/dashboard/legal" },
  { label: "Báo cáo", icon: ChartIcon, href: "/dashboard/reports" },
  { label: "Tự động hoá", icon: BoltIcon, href: "/dashboard/automation" },
  { label: "Nhân sự", icon: StaffIcon, href: "/dashboard/staff" },
  { label: "Cài đặt", icon: SettingsIcon, href: "/dashboard/settings" },
  // Cuối danh sách, nhưng CÓ trong danh sách: hướng dẫn nằm trong tài liệu
  // riêng thì lúc bí không ai nhớ nó ở đâu.
  { label: "Hướng dẫn dùng", icon: BookIcon, href: "/dashboard/huong-dan" },
];

// Các trang mà nhân viên không dùng được (route phía sau chỉ cho quản trị viên).
const CHI_QUAN_TRI = new Set([
  "/dashboard/reports",
  "/dashboard/automation",
  "/dashboard/staff",
  "/dashboard/settings",
]);

export default function Sidebar({
  laAdmin = false,
  demo = false,
  onClose,
}: {
  laAdmin?: boolean;
  demo?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const muc = navItems.filter((item) => laAdmin || !item.href || !CHI_QUAN_TRI.has(item.href));

  return (
    <aside
      className={
        onClose
          ? "flex min-h-full flex-col p-4"
          : "hidden w-64 shrink-0 flex-col border-r border-white/[0.08] bg-white/[0.02] p-4 sm:flex"
      }
    >
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng menu"
          className="absolute right-3 top-2 h-11 w-11 rounded-xl text-2xl hover:bg-white/10"
        >
          ×
        </button>
      )}
      <Link
        onNavigate={onClose}
        href="/"
        className="mb-8 flex items-center gap-2 px-2 text-lg font-extrabold tracking-tight"
      >
        <span className="bg-gradient-to-br from-emerald-400 to-teal-300 bg-clip-text text-transparent">▲</span>
        ANSER
      </Link>

      <nav className="flex flex-1 flex-col gap-1">
        {muc.map((item) => {
          const Icon = item.icon;
          const content = (
            <>
              <Icon className="h-[18px] w-[18px]" />
              {item.label}
            </>
          );
          const active = item.href
            ? item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname === item.href || pathname.startsWith(`${item.href}/`)
            : false;

          return item.href ? (
            <Link
              key={item.label}
              href={item.href}
              onNavigate={onClose}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                active
                  ? "bg-gradient-to-r from-violet-600/20 to-sky-500/10 text-white"
                  : "text-zinc-400 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              {content}
            </Link>
          ) : (
            <button
              key={item.label}
              type="button"
              disabled
              className="flex cursor-not-allowed items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-500"
              title="Sắp ra mắt"
            >
              {content}
            </button>
          );
        })}
      </nav>

      <div className="space-y-3 rounded-xl border border-white/[0.08] bg-black/30 p-4">
        <div>
          <p className="text-xs font-semibold text-zinc-300">ANSER Engine v2.0</p>
          {demo && <p className="mt-1 text-[11px] text-zinc-500">Bản demo — dữ liệu mẫu</p>}
        </div>
        <div className="border-t border-white/[0.06] pt-3">
          <TrangThaiAI />
        </div>
      </div>
    </aside>
  );
}
