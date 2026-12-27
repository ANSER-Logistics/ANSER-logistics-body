import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi, afterEach } from "vitest";
import Sidebar from "@/components/dashboard/Sidebar";
import Topbar from "@/components/dashboard/Topbar";
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({}) }));
afterEach(() => vi.unstubAllGlobals());

it.each([true, false])("menu điện thoại giữ đúng các mục theo quyền admin=%s", (laAdmin) => {
  vi.stubGlobal("React", React);
  const links = (html: string) => Array.from(html.matchAll(/href="([^"]+)"/g), (m) => m[1]);
  const desktop = renderToStaticMarkup(React.createElement(Sidebar, { laAdmin }));
  const mobile = renderToStaticMarkup(React.createElement(Sidebar, { laAdmin, onClose: vi.fn() }));
  expect(links(mobile)).toEqual(links(desktop));
  expect(links(mobile)).toContain("/dashboard/sales");
  for (const path of ["staff", "automation", "reports", "settings"])
    expect(links(mobile).includes("/dashboard/" + path)).toBe(laAdmin);
  expect(mobile).toContain('aria-label="Đóng menu"');
  expect(mobile).toContain("ANSER Engine");
});

it("nút mở menu liên kết với hộp điều hướng và ô tìm kiếm vẫn có nhãn", () => {
  vi.stubGlobal("React", React);
  const bar = renderToStaticMarkup(React.createElement(Topbar, {}));
  expect(bar).toContain('aria-label="Mở menu"');
  expect(bar).toContain('aria-controls="mobile-nav"');
  expect(bar).toContain('id="mobile-nav"');
  expect(bar).toContain('aria-label="Tìm sản phẩm"');
});
