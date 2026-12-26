import HealthReportPanel from "@/components/dashboard/HealthReportPanel";

export const metadata = {
  title: "Khám sổ kho — ANSER",
};

export default function HealthReportPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Khám sổ kho</h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-500">
          Nộp tệp Excel xuất từ phần mềm kế toán để biết chỗ nào sổ đang lệch kho, nên hỏi ai và liên quan bao nhiêu
          tiền.
        </p>
      </header>
      <HealthReportPanel />
    </div>
  );
}
