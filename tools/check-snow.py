"""Проверка снегопада и расчистки сугробов в Chromium без роутера и сети."""
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
static = root / "htdocs/luci-static"
source = (static / "resources/dementre-snow.js").read_text()
config = (root / "root/etc/config/dementre").read_text()
for flag in ("snow", "snowdrifts"):
    assert f"option {flag} '0'" in config

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"))
    for snow, drifts in [(False, False), (True, False), (False, True), (True, True)]:
        page = browser.new_page(viewport={"width": 1200, "height": 800})
        page.set_content("""<!doctype html><html data-darkmode="true"><body class="dm-admin">
            <button style="position:fixed;left:505px;bottom:0" onclick="this.textContent='OK'">Тест</button>
            </body></html>""")
        page.add_style_tag(path=static / "dementre/cascade.css")
        # Управляем временем вручную, чтобы проверка не зависела от частоты кадров.
        page.evaluate("""([src, snow, drifts]) => {
            let time = 0, pending;
            window.requestAnimationFrame = cb => { pending = cb; return 1; };
            window.advance = n => {
                while (n-- && pending) {
                    const cb = pending;
                    pending = null;
                    cb(time += 100);
                }
                return !!pending;
            };
            const winter = new Function('baseclass', src)({extend: obj => obj});
            winter.mount(snow, drifts);
            winter.mount(snow, drifts);
            window.depth = x => {
                const c = document.querySelector('#dm-snowdrifts');
                const pixels = c.getContext('2d').getImageData(x - c.getBoundingClientRect().left, 0, 1, c.height);
                return pixels.data.filter((a, i) => i % 4 === 3 && a > 0).length;
            };
            advance(1);
        }""", [source, snow, drifts])
        assert page.locator("#dm-snow").count() == int(snow)
        assert page.locator("#dm-snowdrifts").count() == int(drifts)
        if snow:
            picture = "document.querySelector('#dm-snow').toDataURL()"
            before = page.evaluate(picture)
            page.evaluate("advance(2)")
            assert before != page.evaluate(picture)
        if drifts:
            assert page.evaluate("depth(510)") < 6
            assert page.evaluate("advance(310)") == snow
            assert page.evaluate("depth(510)") > 12
            untouched = page.evaluate("depth(900)")
            page.mouse.move(450, 791)
            page.mouse.move(600, 791, steps=12)
            page.evaluate("advance(2)")
            assert page.evaluate("[depth(460),depth(510),depth(590)].every(h=>h<5)")
            assert page.evaluate("depth(900)") == untouched
            page.evaluate("advance(120)")
            assert page.evaluate("depth(510)") > 9
        page.locator("button").click()
        assert page.locator("button").inner_text() == "OK"
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(120)
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        assert page.evaluate("Array.from(document.querySelectorAll('canvas')).every(c=>c.width===390)")
        page.close()
    browser.close()
print("Четыре сочетания настроек, движение, рост, очистка и повторное накопление снега проверены")
