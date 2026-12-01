import FreightRatePanel from "@/components/dashboard/FreightRatePanel";

export const metadata = {
  title: "So giá nhà xe — ANSER",
};

export default function FreightRatesPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-white">So giá nhà xe</h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-zinc-500">
          Tải bảng giá (.xlsx) của từng nhà xe, chọn tuyến và tải trọng để xếp giá trước thuế cộng phí
          lưu ca. Thiếu thông tin thì nhà xe đó không được xếp hạng. Bảng giá không được lưu: tải lại
          trang là phải tải tệp lại.
        </p>
      </header>
      <FreightRatePanel />
    </div>
  );
}
