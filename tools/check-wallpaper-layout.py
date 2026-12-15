"""Browser regression for the CBI wallpaper row. Isolated DOM fixture, not a live router."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

css=Path(sys.argv[1]).resolve()
html='''<!doctype html><html data-darkmode="true" lang="ru"><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box} body{margin:0}
.cbi-value-title{float:left;word-break:break-all;overflow-wrap:anywhere}
.cbi-value-field{margin-left:40%}
input[type=file]{font:16px sans-serif}
</style></head><body class="dm-admin">
<div id="maincontent"><div id="view"><div id="cbi-dementre">
<div class="cbi-section"><div id="cbi-dementre-main"><div data-tab="appearance">
<section class="dm-appearance-block"><h3>Фоны</h3>
<div class="cbi-value" data-name="_own_wallpaper" data-widget="CBI.DummyValue">
<label class="cbi-value-title">Своё изображение</label>
<div class="cbi-value-field"><div class="dm-own-wallpaper">
<input type="file"><button class="btn">Удалить своё изображение</button>
<span role="status">Изображение сохранено на роутере.</span>
</div><div class="cbi-value-description">JPG, PNG или WebP до 15 МБ. Изображение сохраняется на роутере и применяется для всех устройств.</div></div></div>
</section><section class="dm-appearance-block"><h3>Цветовая гамма</h3>
<div class="cbi-value" data-name="palette_accent" data-widget="CBI.Value"><label class="cbi-value-title">Акцент: кнопки, ссылки, выделение</label><div class="cbi-value-field"><input type="color"><div class="cbi-value-description">Выберите основной оттенок.</div></div></div>
</section></div></div></div></div></div></div></body></html>'''
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page()
    page.set_content(html)
    page.add_style_tag(path=css)
    for width in (320,375,390,430,700,1024):
        page.set_viewport_size({"width":width,"height":844})
        row=page.locator('[data-name="_own_wallpaper"]')
        assert row.evaluate("""e=>{
            const b=e.getBoundingClientRect();
            const t=e.querySelector('.cbi-value-title').getBoundingClientRect();
            const d=e.querySelector('.cbi-value-description').getBoundingClientRect();
            const c=e.querySelector('.dm-own-wallpaper').getBoundingClientRect();
            const f=e.querySelector('input[type=file]').getBoundingClientRect();
            const a=e.querySelector('button').getBoundingClientRect();
            return t.width>=b.width*.9 && d.width>=b.width*.9 && c.width<=b.width+1
                && f.right<=b.right+1 && a.right<=b.right+1 && (innerWidth>700 || a.top>=f.bottom);
        }"""), f"Wallpaper row at {width}px"
        assert page.locator('[data-name="palette_accent"]').evaluate("""e=>e.querySelector('.cbi-value-title').getBoundingClientRect().width>=e.getBoundingClientRect().width*.9"""),width
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
        print(f"PASS {width}px")
    browser.close()
