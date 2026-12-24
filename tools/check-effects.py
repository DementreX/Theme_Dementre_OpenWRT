"""Движение, совместное включение и остановка фоновых эффектов."""
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

static = Path('htdocs/luci-static')
source = (static/'resources/dementre-effects.js').read_text()
config = Path('root/etc/config/dementre').read_text()
keys = 'aurora stars rain web leaves fireflies flows'.split()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    for names in [[key] for key in keys] + [keys]:
        page = browser.new_page(viewport={'width':390,'height':650})
        page.set_content('<!doctype html><body class="dm-admin"><button>Меню</button></body>')
        page.add_style_tag(path=str(static/'dementre/cascade.css'))
        for key in names:
            assert f"option {key} '0'" in config
        page.evaluate("""([src,options])=>{
            const effects = new Function('baseclass',src)({extend:x=>x});
            let tick;
            window.requestAnimationFrame = fn=>{tick=fn;return 1};
            window.step = t=>{tick(t);return document.querySelector('#dm-effects').toDataURL()};
            window.flow = speed=>document.dispatchEvent(new CustomEvent('dm-traffic',{detail:[speed,speed]}));
            effects.mount(options);
            effects.mount(options);
        }""", [source, dict.fromkeys(names,'1')])
        layer = page.locator('#dm-effects')
        assert layer.count() == 1 and layer.bounding_box()['width'] == 390
        assert layer.evaluate("el=>getComputedStyle(el).pointerEvents") == 'none'
        blank = layer.evaluate('el=>el.toDataURL()')
        page.evaluate('flow(4)')
        first = page.evaluate('step(100)')
        page.mouse.move(160,280)
        assert blank != first and first != page.evaluate('step(250)'), names
        if names == ['flows']:
            page.evaluate('flow(0)')
            assert layer.evaluate('el=>el.toDataURL()') == blank
        page.close()
    browser.close()
print('Семь эффектов проверены по отдельности и вместе')
