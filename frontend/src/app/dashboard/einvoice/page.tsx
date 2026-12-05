import EinvoicePanel from "@/components/dashboard/EinvoicePanel";

export const metadata = {
  title: "Hoá đơn điện tử — ANSER",
};

export default function EinvoicePage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">Hoá đơn điện tử</h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-500">
          Tải tệp XML của một hoá đơn: hệ thống tính lại tiền, khớp dòng hàng với mã trong kho và dựng
          bản nháp phiếu nhập. Chưa ghi vào kho; tệp không được lưu.
        </p>
      </header>
      <EinvoicePanel />
    </div>
  );
}
