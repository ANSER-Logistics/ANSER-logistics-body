import { sumStockQuantity } from "@/lib/stockQuantity";
import BarChartCard from "@/components/dashboard/BarChartCard";
import StatCard from "@/components/dashboard/StatCard";
import { AlertTriangleIcon, ArrowDownIcon, ArrowUpIcon, BoxIcon, ChartIcon } from "@/components/dashboard/icons";
import { ngayCuaVN } from "@/lib/ngayVN";
import { getReportSummary } from "@/server/reports";
import { getSessionUser } from "@/server/session";
import { redirect } from "next/navigation";
import { productStatus } from "@/server/store/products";
import { gopNhap, layBayNgay, type KyNhap } from "@/server/tongQuan";

// Số liệu đọc từ database theo từng lượt xem. Thiếu dòng này, bản build production dựng sẵn trang lúc build:
// số không đổi cho tới lần build sau, và build hỏng khi database chưa chạy.
export const dynamic = "force-dynamic";

const statusStyles: Record<string, string> = {
  "Còn hàng": "bg-emerald-500/15 text-emerald-400",
  "Sắp hết": "bg-amber-500/15 text-amber-400",
  "Hết hàng": "bg-red-500/15 text-red-400",
};

const vnd = (n: number) => `${n.toLocaleString("vi-VN")}₫`;
const ngayNgan = (iso: string) => iso.slice(5).split("-").reverse().join("/");

function theNhap(nhan: string, ky: KyNhap) {
  return (
    <StatCard
      label={nhan}
      value={ky.tienNhap === null ? "chưa biết" : vnd(ky.tienNhap)}
      note={ky.phieuThieuGia ? `Chưa gồm ${ky.phieuThieuGia} phiếu chưa ghi giá` : "Theo giá ghi trên phiếu nhập"}
      accent="violet"
      icon={ArrowDownIcon}
    />
  );
}

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const { totalProducts, dailyFlow, products, lowStockCount } = await getReportSummary();
  const admin = user.role === "admin";
  // Số tiền chỉ tải cho quản trị viên: không có trong trang gửi cho nhân viên.
  const bayNgay = admin ? await layBayNgay() : null;
  const sapHet = products.filter((p) => productStatus(p.stock) !== "Còn hàng").sort((a, b) => a.stock - b.stock);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Tổng quan</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Hôm nay {ngayCuaVN(new Date()).split("-").reverse().join("/")} (giờ Việt Nam)
        </p>
      </div>

      {bayNgay ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Doanh thu hôm nay"
              value={vnd(bayNgay[6].doanhThu)}
              note={`${bayNgay[6].soHoaDon} hoá đơn`}
              accent="emerald"
              icon={ChartIcon}
            />
            {theNhap("Nhập hàng hôm nay", gopNhap(bayNgay.slice(6)))}
            {theNhap("Nhập hàng 3 ngày", gopNhap(bayNgay.slice(4)))}
            {theNhap("Nhập hàng 7 ngày", gopNhap(bayNgay))}
          </div>
          <BarChartCard
            title="Doanh thu và nhập hàng 7 ngày (đồng)"
            data={bayNgay.map((d) => ({ label: ngayNgan(d.ngay), a: d.doanhThu, b: d.tienNhap }))}
            legendA="Doanh thu"
            legendB="Nhập hàng (phiếu có giá)"
            colorA="bg-emerald-500"
            colorB="bg-violet-600"
          />
          <p className="-mt-3 text-xs text-zinc-500">
            Nhập hàng không phải toàn bộ chi phí: lương, thuê kho, vận chuyển chưa được ghi trong ANSER.
          </p>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Tổng sản phẩm" value={String(totalProducts)} accent="sky" icon={BoxIcon} />
            <StatCard
              label="Nhập kho 7 ngày qua"
              value={String(sumStockQuantity(dailyFlow.map((d) => d.a)))}
              accent="emerald"
              icon={ArrowDownIcon}
            />
            <StatCard
              label="Xuất kho 7 ngày qua"
              value={String(sumStockQuantity(dailyFlow.map((d) => d.b)))}
              accent="violet"
              icon={ArrowUpIcon}
            />
            <StatCard label="Cảnh báo tồn kho" value={String(lowStockCount)} accent="red" icon={AlertTriangleIcon} />
          </div>
          <BarChartCard
            title="Nhập / Xuất kho 7 ngày qua"
            data={dailyFlow}
            legendA="Nhập"
            legendB="Xuất"
            colorA="bg-sky-500"
            colorB="bg-violet-600"
          />
        </>
      )}

      <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.02]">
        <div className="border-b border-white/[0.08] p-5">
          <h3 className="text-sm font-semibold text-zinc-200">Hàng sắp hết và hết hàng ({sapHet.length})</h3>
        </div>
        {sapHet.length === 0 ? (
          <p className="p-5 text-sm text-zinc-500">Không có mặt hàng nào sắp hết.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-zinc-500 uppercase">
                  <th className="px-5 py-3 font-medium">Mã SP</th>
                  <th className="px-5 py-3 font-medium">Tên sản phẩm</th>
                  <th className="px-5 py-3 font-medium">Tồn kho</th>
                  <th className="px-5 py-3 font-medium">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {sapHet.slice(0, 10).map((p) => (
                  <tr key={p.code} className="border-b border-white/[0.05] last:border-0">
                    <td className="px-5 py-3 font-mono text-xs text-zinc-400">{p.code}</td>
                    <td className="px-5 py-3 font-medium">{p.name}</td>
                    <td className="px-5 py-3 text-zinc-400">
                      {p.stock} {p.unit}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[productStatus(p.stock)] ?? "bg-white/10 text-zinc-300"}`}
                      >
                        {productStatus(p.stock)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {sapHet.length > 10 ? (
          <p className="p-4 text-xs text-zinc-500">Còn {sapHet.length - 10} mặt hàng nữa: xem trang Sản phẩm.</p>
        ) : null}
      </div>
    </div>
  );
}
