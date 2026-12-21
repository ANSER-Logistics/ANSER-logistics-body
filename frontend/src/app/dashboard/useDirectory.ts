import { useEffect, useState } from "react";

type Result<T> = { url: string; revision: number; rows: T[]; error: string | null };

export function useDirectory<T>(key: "products" | "customers", search: string, categoryId = "") {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (categoryId) params.set("categoryId", categoryId);
  const url = `/api/${key}?${params}`;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(url, { signal });
        const data = await response.json();
        if (!response.ok || !Array.isArray(data?.[key])) throw new Error();
        if (!signal.aborted) setResult({ url, revision, rows: data[key], error: null });
      } catch {
        if (!signal.aborted) setResult({ url, revision, rows: [], error: "Không tải được danh sách." });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, key, revision]);
  // Ẩn dữ liệu cũ ngay trong 250 ms chờ người dùng gõ tiếp.
  const current = result?.url === url && result.revision === revision ? result : null;
  return { rows: current?.rows ?? [], loading: !current, error: current?.error, load: () => setRevision((n) => n + 1) };
}
