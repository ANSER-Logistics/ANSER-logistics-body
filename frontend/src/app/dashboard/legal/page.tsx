import LegalTabs from "@/components/dashboard/LegalTabs";

export const metadata = {
  title: "Hạn và văn bản — ANSER",
};

export default function LegalPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Hạn và văn bản</h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-500">
          Hạn nộp sắp tới theo hồ sơ doanh nghiệp, và văn bản mới trên Cổng văn bản Chính phủ, Công báo
          điện tử. Mỗi dòng dẫn tới nguồn; hệ thống không thay lời kế toán.
        </p>
      </header>
      <LegalTabs />
    </div>
  );
}
