"""Optional UI regression checks for an isolated, seeded Body on localhost."""
from playwright.sync_api import expect, sync_playwright
import sys

port = int(sys.argv[1]) if len(sys.argv) > 1 else 3100
base = f"http://127.0.0.1:{port}"


def run(page):
    def go(route):
        page.goto(base + "/dashboard/" + route, wait_until="load")
        expect(page.get_by_label("Menu tài khoản")).not_to_have_text("?")

    def button(label):
        return page.get_by_role("button", name=label, exact=True).first

    def inside(locator):
        box = locator.bounding_box()
        assert box and box["x"] >= 0 and box["y"] >= 0, box
        assert box["x"] + box["width"] <= page.viewport_size["width"] + 1, box
        assert box["y"] + box["height"] <= page.viewport_size["height"] + 1, box

    page.goto(base + "/login")
    page.get_by_text("Tài khoản demo", exact=False).first.click()
    button("Đăng nhập").click()
    page.wait_for_url(base + "/dashboard")
    expect(page.locator("html")).to_have_attribute("lang", "vi")
    for width, height in [(375, 812), (1440, 900), (640, 800), (812, 375), (320, 568)]:
        page.set_viewport_size({"width": width, "height": height})
        go("sales")
        button("Menu tài khoản").click()
        page.keyboard.press("Escape")
        expect(button("Đăng xuất")).to_be_hidden()
        expect(button("Menu tài khoản")).to_be_focused()
        button("Menu tài khoản").click()
        page.mouse.click(width // 2, height - 10)
        expect(button("Đăng xuất")).to_be_hidden()
        button("Hỏi ANSER").click()
        inside(button("Đóng"))
        expect(page.get_by_text("Hỏi ANSER", exact=True)).to_have_css("color", "rgb(255, 255, 255)")
        page.keyboard.press("Escape")
        expect(button("Hỏi ANSER")).to_be_visible()
        button("Thêm dòng").click()
        qty = page.get_by_label("Số lượng dòng 2", exact=True)
        qty.scroll_into_view_if_needed()
        inside(qty)
        inside(button("Xoá dòng 2"))
        button("Xoá dòng 2").click()
        expect(qty).to_have_count(0)
        assert page.locator("main").evaluate("m => m.scrollWidth <= m.clientWidth")
        for slug, action in [
            ("inventory", "Tạo phiếu"),
            ("products", "Thêm sản phẩm"),
            ("products", "Nhập Excel"),
            ("customers", "Thêm khách hàng"),
            ("staff", "Thêm nhân viên"),
            ("staff", "Thêm tài khoản"),
        ]:
            go(slug)
            if action == "Thêm sản phẩm":
                edit = button("Sửa SP-001")
                edit.scroll_into_view_if_needed()
                inside(edit)
                assert page.locator("main").evaluate("m => m.scrollWidth <= m.clientWidth")
                assert edit.evaluate("e => !e.closest('table').parentElement.scrollLeft")
            trigger = button(action)
            trigger.click()
            dialog = page.locator("dialog[open]")
            expect(dialog).to_be_visible()
            page.keyboard.press("Tab")
            assert dialog.evaluate("d => d.contains(document.activeElement)")
            last = dialog.locator("button").last
            last.scroll_into_view_if_needed()
            inside(last)
            page.keyboard.press("Escape")
            expect(dialog).to_have_count(0)
            expect(trigger).to_be_focused()
        print("OK", width, height, flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=pw.chromium.executable_path)
        run(browser.new_page())
        browser.close()
