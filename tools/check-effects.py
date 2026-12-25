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
        # Дождь должен двигаться и между соседними кадрами дисплея 60 Гц.
        if names == ['rain']:
            second=page.evaluate('step(116.7)')
            assert second != page.evaluate('step(133.3)') and second != page.evaluate('step(150)')
        page.mouse.move(160,280)
        assert blank != first, names
        page.evaluate('step(200)')
        assert first != page.evaluate('step(250)'), names
        if names == ['flows']:
            page.evaluate('flow(0)')
            assert layer.evaluate('el=>el.toDataURL()') == blank
        page.close()
    menu=(static/'resources/menu-dementre.js').read_text()
    helper=menu[menu.index('function sideLayer'):menu.index('function watchTabs')]
    page=browser.new_page()
    page.set_content('<!doctype html><body class="dm-admin dm-open"><aside id="dm-side"><button>Меню</button><div style="height:200vh"></div></aside></body>')
    page.add_style_tag(path=str(static/'dementre/cascade.css'))
    page.evaluate("""([src,helper,snow])=>{
        const E=(tag,attrs)=>{const el=document.createElement(tag);for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);return el};
        const mirror=new Function('E',helper+';return sideLayer;')(E);
        const load=s=>new Function('baseclass',s)({extend:x=>x});
        load(src).mount({aurora:'1'},mirror);
        load(snow).mount(true,true,mirror);
    }""",[source,helper,(static/'resources/dementre-snow.js').read_text()])
    for width in [1280,390]:
        page.set_viewport_size(dict(width=width,height=680))
        page.wait_for_function("""()=>{
            const layers=[...document.querySelectorAll('#dm-side canvas')];
            return layers.length===3 && layers.every(el=>el.width>0 && getComputedStyle(el).pointerEvents==='none')
                && layers[0].getContext('2d').getImageData(0,0,layers[0].width,680).data.some(v=>v);
        }""",timeout=4000)
        page.locator('#dm-side button').click(timeout=2500)
    browser.close()
print('Семь эффектов проверены по отдельности и вместе')
