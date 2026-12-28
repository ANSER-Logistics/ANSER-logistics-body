// Giới hạn trong bộ nhớ của 1 process Next.js — KHÔNG đồng bộ giữa nhiều instance. Nếu sau
// này scale ngang nhiều instance, mỗi instance có bộ đếm riêng nên giới hạn thật sẽ cao hơn
// MAX_ATTEMPTS nhân với số instance. Cần Redis (hoặc tương tự) nếu scale ngang.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

const attempts = new Map<string, { count: number; failures: number; resetAt: number }>();

// Giữ chỗ trước khi kiểm tra mật khẩu để các yêu cầu đồng thời cùng chịu giới hạn.
// Callback chỉ cập nhật cửa sổ đã cấp chỗ, kể cả khi xác thực kết thúc muộn.
export function checkLoginRateLimit(key: string) {
  const now = Date.now();
  let entry = attempts.get(key);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, failures: 0, resetAt: now + WINDOW_MS };
    attempts.set(key, entry);
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return {
      allowed: false as const,
      retryAfter: Math.ceil((entry.resetAt - now) / 1000),
      allFailed: entry.failures === MAX_ATTEMPTS,
    };
  }
  entry.count++;
  const windowEntry = entry;
  return {
    allowed: true as const,
    recordFailure() {
      windowEntry.failures++;
    },
  };
}
