import { NextResponse } from "next/server";
import { brainErrorToHttp, compareFreightRates, importFreightRates, type BrainRateQuery } from "@/server/brain";
import { getSessionUser } from "@/server/session";
import { layFileTaiLen, truongText } from "@/server/uploadGuard";

/**
 * Bảng giá nhà xe. Hai việc trên một đường dẫn:
 *   - multipart: đọc một tệp .xlsx thành các dòng giá;
 *   - JSON: so các dòng đã đọc cho một tuyến.
 *
 * Không lưu tệp hay bảng giá vào đâu: giá nhà xe là dữ liệu kinh doanh của khách.
 * Brain kiểm từng trường (từ chối trường lạ, số âm), nên ở đây không lặp lại.
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ message: "Chưa đăng nhập" }, { status: 401 });

  try {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const kq = await layFileTaiLen(request);
      if (kq instanceof NextResponse) return kq;
      const opts: Record<string, string> = {};
      for (const k of ["carrier", "sheet", "don_vi", "thue", "gio_ca", "gio_mien_phi"]) {
        opts[k] = truongText(kq.form, k) ?? "";
      }
      return NextResponse.json(await importFreightRates(kq.file, opts));
    }
    const body = (await request.json().catch(() => null)) as BrainRateQuery | null;
    if (!body || !Array.isArray(body.dong) || body.dong.length === 0) {
      return NextResponse.json({ message: "Chưa có dòng giá nào để so." }, { status: 400 });
    }
    return NextResponse.json(await compareFreightRates(body));
  } catch (error) {
    const { status, body, headers } = brainErrorToHttp(error);
    return NextResponse.json({ ...body, message: body.detail }, { status, headers });
  }
}
