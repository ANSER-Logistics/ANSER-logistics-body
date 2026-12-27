import { NextResponse } from "next/server";
import { requireAdminUser } from "@/server/session";
import { createExpense, EXPENSE_CATEGORIES, listExpenses } from "@/server/store/operatingExpenses";
import { vnStartOfDayMonthsAgo } from "@/server/vnTime";

// Chi phí vận hành — chỉ admin xem/ghi (dữ liệu lương, nhạy cảm hơn sản phẩm).
export async function GET(request: Request) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { searchParams } = new URL(request.url);
  const monthsParam = Number(searchParams.get("months"));
  const months = Number.isFinite(monthsParam) && monthsParam > 0 ? monthsParam : undefined;
  const since = months ? vnStartOfDayMonthsAgo(new Date(), months) : undefined;

  const expenses = await listExpenses({ since });
  return NextResponse.json({ expenses });
}

export async function POST(request: Request) {
  const { response } = await requireAdminUser();
  if (response) return response;

  const { date, category, amount, note } = await request.json().catch(() => ({}));

  if (!date || Number.isNaN(new Date(date).getTime())) {
    return NextResponse.json({ message: "Thiếu hoặc sai ngày phát sinh." }, { status: 400 });
  }
  if (!EXPENSE_CATEGORIES.includes(category)) {
    return NextResponse.json({ message: "Loại chi phí không hợp lệ." }, { status: 400 });
  }
  const amountNum = Number(amount);
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    return NextResponse.json({ message: "Số tiền phải lớn hơn 0." }, { status: 400 });
  }

  const expense = await createExpense({
    date: new Date(date),
    category,
    amount: amountNum,
    note: note || undefined,
  });
  return NextResponse.json({ expense }, { status: 201 });
}
