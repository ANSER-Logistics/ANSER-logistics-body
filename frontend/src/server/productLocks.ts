// Dùng chung thứ tự khoá UUID dù thứ tự dòng trên chứng từ khác nhau.
export function compareProductIds(a: string, b: string) {
  const left = a.toLowerCase(),
    right = b.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
}

export function isDeadlock(error: unknown): boolean {
  return error instanceof Error && (("code" in error && error.code === "40P01") || isDeadlock(error.cause));
}
