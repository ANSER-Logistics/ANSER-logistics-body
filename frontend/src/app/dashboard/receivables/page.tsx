import ReceivablesPanel from "@/components/dashboard/ReceivablesPanel";

export const metadata = {
  title: "Công nợ phải thu — ANSER",
};

export default function ReceivablesPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Công nợ phải thu</h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-500">
          Khoản nào đã quá hạn, khoản nào sắp đến hạn. Chỉ gồm hoá đơn lập trong ANSER có đặt hạn
          thanh toán; công nợ đang theo dõi ở phần mềm kế toán không nằm ở đây.
        </p>
      </header>
      <ReceivablesPanel />
    </div>
  );
}
