type Profile = { id: string; name: string; position: string | null; phone: string | null };

// Chỉ thêm thông tin khi cần phân biệt người trùng tên.
export function employeeLabels(employees: Profile[]) {
  const counts = new Map<string, number>();
  const key = (s: string) => s.trim().normalize("NFC").toLowerCase();
  for (const e of employees) counts.set(key(e.name), (counts.get(key(e.name)) ?? 0) + 1);
  const labels = new Map<string, string>();
  const used = new Set<string>();
  const collisions = new Set<string>();
  for (const e of employees) {
    const label =
      counts.get(key(e.name)) === 1
        ? e.name
        : [e.name, e.position?.trim(), e.phone?.trim()].filter(Boolean).join(" · ");
    if (used.has(key(label))) collisions.add(key(label));
    used.add(key(label));
    labels.set(e.id, label);
  }
  for (const [id, label] of labels) {
    if (collisions.has(key(label))) labels.set(id, label + " · " + id);
  }
  return labels;
}
