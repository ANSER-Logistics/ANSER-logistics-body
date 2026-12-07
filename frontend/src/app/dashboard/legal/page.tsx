import LegalUpdatesPanel from "@/components/dashboard/LegalUpdatesPanel";

export const metadata = {
  title: "Văn bản mới — ANSER",
};

export default function LegalPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Văn bản mới</h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-500">
          Luật, nghị định, thông tư vừa xuất hiện trên Cổng văn bản Chính phủ và Công báo điện tử, kèm đường dẫn tới bản
          gốc. Hệ thống chỉ báo văn bản mới, không kết luận doanh nghiệp phải làm gì.
        </p>
      </header>
      <LegalUpdatesPanel />
    </div>
  );
}
