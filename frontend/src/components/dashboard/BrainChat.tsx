"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { CHAT_OFF_MESSAGE, isMockReply, readChatHealth } from "./brainChatHealth.mjs";

/**
 * Khung hỏi đáp với Brain — nút trên thanh đầu trang, dùng được ở mọi trang trong dashboard.
 *
 * Ba điều màn hình này phải làm đúng, vì làm sai thì người dùng tin vào thứ
 * không có thật:
 *
 *  1. `/chat` của Brain là BẤT ĐỒNG BỘ (trả task_id rồi chạy nền). Bên server
 *     `askBrain()` đã chờ hộ, nhưng câu hỏi phức tạp vẫn mất vài chục giây —
 *     phải cho thấy là đang chạy, đừng để màn hình đứng im như treo.
 *  2. Lỗi KHÔNG được hiện như một câu trả lời. Bong bóng lỗi phải trông khác
 *     hẳn bong bóng trả lời, nếu không người ta đọc lời xin lỗi của hệ thống
 *     như thể đó là kết luận nghiệp vụ.
 *  3. Brain bận (503) là tín hiệu điều tiết tải có chủ đích, không phải sự cố —
 *     nói rõ "thử lại sau N giây" thay vì "đã xảy ra lỗi".
 */

type Msg =
  | { role: "user"; text: string }
  | { role: "brain"; text: string; confidence?: number | null; sources?: string[] | null }
  | { role: "error"; text: string; retryAfter?: number };

const SUGGESTIONS = [
  "Tháng này bán được bao nhiêu?",
  "Mặt hàng nào tồn kho lâu nhất?",
  "Lãi gộp quý này so với quý trước thế nào?",
];

export default function BrainChat() {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<"checking" | Awaited<ReturnType<typeof readChatHealth>>>("checking");
  const chatLocked = health === "checking" || health === "off";
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let current = true;
    void readChatHealth().then((state) => {
      if (current) setHealth(state);
    });
    return () => {
      current = false;
    };
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy || chatLocked) return;

    // Hội thoại chỉ sống trong state này (không lưu DB): gửi kèm các lượt trước để Brain hiểu câu
    // nối tiếp. Bỏ bong bóng lỗi. `text` của Brain là nguyên `answer` — nhánh "giải thích số" bên
    // Brain tìm khối JSON trong đó. Cắt 4000 ký tự vì route và Brain từ chối tin dài hơn.
    const history = messages
      .flatMap((m) =>
        m.role === "user"
          ? [{ role: "user", content: m.text }]
          : m.role === "brain"
            ? [{ role: "assistant", content: m.text }]
            : [],
      )
      .slice(-6)
      .map((t) => ({ ...t, content: t.content.slice(0, 4000) }));

    setMessages((m) => [...m, { role: "user", text: question }]);
    setInput("");
    setBusy(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const retryAfter = Number(res.headers.get("Retry-After"));
        setMessages((m) => [
          ...m,
          {
            role: "error",
            text: data.detail ?? data.error ?? `Lỗi ${res.status}`,
            retryAfter: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
          },
        ]);
        return;
      }

      if (isMockReply(data.reply)) {
        setMessages((m) => [...m, { role: "error", text: CHAT_OFF_MESSAGE }]);
        setHealth("off");
        return;
      }

      setMessages((m) => [
        ...m,
        { role: "brain", text: data.reply ?? "", confidence: data.confidence, sources: data.sources },
      ]);
    } catch (e) {
      setMessages((m) => [...m, { role: "error", text: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) setOpen(false);
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setHealth("checking");
          setOpen(true);
        }}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-sky-500 text-2xl shadow-lg shadow-violet-900/40 transition-transform hover:-translate-y-0.5"
        title="Hỏi ANSER"
        aria-label="Hỏi ANSER"
      >
        ▲
      </button>
    );
  }

  // Tách khỏi backdrop-filter của thanh đầu trang để định vị theo màn hình.
  return createPortal(
    <div className="fixed right-6 bottom-6 z-40 flex h-[32rem] max-h-[calc(100dvh-3rem)] w-[min(24rem,calc(100vw-3rem))] flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-zinc-950 text-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div>
          <p className="text-sm font-bold">Hỏi ANSER</p>
          <p className="text-xs text-zinc-500">Số liệu do máy tính bằng code, không phải model đoán</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg px-2 py-1 text-zinc-400 hover:text-white"
          aria-label="Đóng"
        >
          ✕
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {health === "checking" && (
          <p role="status" className="text-sm text-zinc-400">
            Đang kiểm tra trạng thái trò chuyện…
          </p>
        )}
        {health === "off" && (
          <p role="status" className="text-sm text-zinc-300">
            {CHAT_OFF_MESSAGE}
          </p>
        )}
        {messages.length === 0 && !chatLocked && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-zinc-500">Thử hỏi:</p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void send(s)}
                className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-left text-sm text-zinc-300 transition-colors hover:bg-white/[0.06]"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {messages.map((m, i) => {
          if (m.role === "user") {
            return (
              <div key={i} className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-sky-600/25 px-3.5 py-2 text-sm whitespace-pre-wrap">
                  {m.text}
                </p>
              </div>
            );
          }
          if (m.role === "error") {
            // Bong bóng lỗi CỐ Ý trông khác hẳn bong bóng trả lời — đọc nhầm
            // lời báo lỗi thành kết luận nghiệp vụ là chuyện có thật.
            return (
              <div key={i} className="rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2.5">
                <p className="text-xs font-bold text-red-400">Không trả lời được</p>
                <p className="mt-1 text-sm whitespace-pre-wrap text-red-300/90">{m.text}</p>
                {m.retryAfter && <p className="mt-1 text-xs text-red-300/70">Thử lại sau {m.retryAfter} giây.</p>}
              </div>
            );
          }
          return (
            <div key={i} className="flex flex-col items-start gap-1">
              <p className="max-w-[90%] rounded-2xl rounded-bl-md bg-white/[0.06] px-3.5 py-2 text-sm whitespace-pre-wrap">
                {m.text}
              </p>
              {(m.confidence !== null && m.confidence !== undefined) || m.sources?.length ? (
                <p className="pl-1 text-xs text-zinc-500">
                  {m.confidence !== null &&
                    m.confidence !== undefined &&
                    `độ tin cậy ${Math.round(m.confidence * 100)}%`}
                  {m.sources?.length ? ` · nguồn: ${m.sources.join(", ")}` : ""}
                </p>
              ) : null}
            </div>
          );
        })}

        {busy && (
          <p className="text-sm text-zinc-500">
            Đang tính<span className="animate-pulse">...</span>
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="flex gap-2 border-t border-white/[0.08] p-3"
      >
        <input
          value={input}
          disabled={chatLocked}
          onChange={(e) => setInput(e.target.value)}
          aria-label="Câu hỏi cho ANSER"
          placeholder="Hỏi về doanh thu, tồn kho, lãi lỗ..."
          maxLength={4000}
          className="min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
        />
        <button
          type="submit"
          disabled={chatLocked || busy || !input.trim()}
          className="rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-black disabled:opacity-40"
        >
          Gửi
        </button>
      </form>
    </div>,
    document.body,
  );
}
