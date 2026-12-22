/** Chỉ so sánh các ô đã sửa. Giữ nguyên null và dấu thời gian gốc khi đối chiếu. */
export function profileChanges<T extends Record<string, string | null>>(
  form: T,
  original: Record<keyof T, string | null>,
) {
  const expected: Record<string, string | null> = {};
  const changes: Record<string, string | null> = {};
  for (const key of Object.keys(form) as (keyof T & string)[]) {
    const old = original[key];
    const display = key === "hireDate" ? old?.slice(0, 10) : old;
    if (form[key] === (display ?? "")) continue;
    changes[key] = form[key] || null;
    expected[key] = old;
  }
  return { ...changes, expected };
}
