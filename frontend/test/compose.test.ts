import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const compose = readFileSync(new URL("../docker-compose.yml", import.meta.url), "utf8");
it("chỉ truyền các biến n8n cần dùng", () => {
  expect(compose).not.toMatch(/^\s*env_file:/m);
  expect([...compose.matchAll(/^\s*- ([A-Z0-9_]+)=/gm)].map((m) => m[1]).sort()).toEqual([
    "GENERIC_TIMEZONE",
    "N8N_INTERNAL_TOKEN",
    "N8N_SECURE_COOKIE",
    "WEBHOOK_URL",
  ]);
  expect(compose).toContain("${N8N_INTERNAL_TOKEN:?");
});
it("giới hạn ba cổng dev trên máy local", () => {
  const ports = compose
    .split(/^ +ports:\s*$/m)
    .slice(1)
    .flatMap((section) =>
      section
        .split(/^    \w/m)[0]
        .split("\n")
        .filter((line) => line.trim().startsWith("-")),
    );
  expect(ports).toHaveLength(3);
  for (const line of ports) expect(line.trim()).toMatch(/^- "127\.0\.0\.1:/);
});
