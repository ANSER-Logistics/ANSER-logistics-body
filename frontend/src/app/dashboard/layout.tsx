import { demoEnabled } from "@/server/demo";
import BrainChat from "@/components/dashboard/BrainChat";
import Sidebar from "@/components/dashboard/Sidebar";
import Topbar from "@/components/dashboard/Topbar";
import { getSessionUser } from "@/server/session";
import { redirect } from "next/navigation";

// Trang tổng quan và Báo cáo đọc database trực tiếp trong server component. Không có
// dòng này, `next build` prerender chúng MỘT LẦN lúc build — production hiển thị số liệu
// đông cứng tại thời điểm build, và build hỏng khi không kết nối được database.
export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Mục không có quyền thì ẩn hẳn. Đây chỉ là thực đơn: quyền thật kiểm ở từng trang và route.
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const laAdmin = user.role === "admin";
  const demo = demoEnabled();
  return (
    <div className="flex min-h-screen bg-[#030305] text-white">
      <Sidebar demo={demo} laAdmin={laAdmin} />
      <div className="flex min-h-screen max-sm:min-w-0 flex-1 flex-col">
        <Topbar laAdmin={laAdmin} demo={demo} />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      {/* Nút nổi thay vì một mục sidebar riêng: câu hỏi thường nảy ra KHI đang
          xem một trang cụ thể, bắt rời trang để đi hỏi là làm mất ngữ cảnh. */}
      <BrainChat />
    </div>
  );
}
