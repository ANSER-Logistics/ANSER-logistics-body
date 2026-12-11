import { NextResponse } from "next/server";
import { z } from "zod";
import { askBrain, brainErrorToHttp } from "@/server/brain";
import { getSessionUser } from "@/server/session";
import { listWarehouses } from "@/server/store/warehouses";
import { parseJsonBody } from "@/server/validation";

const HISTORY_MESSAGE = "Lịch sử hội thoại không hợp lệ (tối đa 20 tin, mỗi tin tối đa 4000 ký tự)";

const chatTurnSchema = z.object({
  role: z.enum(["user", "assistant"], { error: HISTORY_MESSAGE }),
  content: z.string({ error: HISTORY_MESSAGE }).max(4000, HISTORY_MESSAGE),
});

const chatSchema = z.object({
  message: z
    .string({ error: "Thiếu nội dung tin nhắn" })
    .trim()
    .min(1, "Thiếu nội dung tin nhắn")
    .max(4000, "Tin nhắn quá dài (tối đa 4000 ký tự)"),
  warehouseId: z.string().optional().catch(undefined),
  history: z
    .array(chatTurnSchema, { error: HISTORY_MESSAGE })
    .max(20, HISTORY_MESSAGE)
    .nullish()
    .transform((h) => (h ?? []).slice(-6)),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ message: "Chưa đăng nhập" }, { status: 401 });

  const { data: body, response: invalid } = await parseJsonBody(request, chatSchema);
  if (invalid) return invalid;

  const warehouses = await listWarehouses();
  if (warehouses.length === 0) {
    return NextResponse.json({ message: "Chưa có kho nào" }, { status: 409 });
  }
  const warehouse = warehouses.find((w) => w.id === body.warehouseId) ?? warehouses[0];

  try {
    const answer = await askBrain(
      body.message,
      { userId: user.id, warehouseId: warehouse.id },
      body.history,
    );
    return NextResponse.json({
      reply: answer.answer,
      sources: answer.sources ?? null,
      confidence: answer.confidence ?? null,
      warehouseId: warehouse.id,
      taskId: answer.taskId,
    });
  } catch (error) {
    const { status, body: errorBody, headers } = brainErrorToHttp(error);
    return NextResponse.json({ ...errorBody, message: errorBody.detail }, { status, headers });
  }
}
