"""Контраст, логотипы и динамические компоненты в настоящем браузере."""
from argparse import ArgumentParser
from pathlib import Path
from shutil import which
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

parser = ArgumentParser()
parser.add_argument("www", type=Path)
parser.add_argument("--zapret-css", type=Path)
parser.add_argument("--screens", type=Path)
args = parser.parse_args()
htdocs = Path(__file__).resolve().parents[1] / 'htdocs'
html = '''<!doctype html><html lang="ru" data-dm-skin="win98" data-dm-mode="dark">
<meta charset="utf-8"><link rel="icon" href="/luci-static/dementre/logo.svg">
<script src="/luci-static/dementre/daylight.js"></script>
<link rel="stylesheet" href="/luci-static/bootstrap/cascade.css">
<link rel="stylesheet" href="/luci-static/bootstrap/mobile.css" media="(max-width:854px)">
<link rel="stylesheet" href="/luci-static/dementre/cascade.css">
<link id="dm-components" rel="stylesheet" href="/luci-static/dementre/components.css">
<link rel="stylesheet" href="/luci-static/dementre/widgets.css">
<script defer src="/luci-static/dementre/components.js"></script>
<body class="dm-admin" data-dm-wallpaper="default">
<aside id="dm-side"><a class="dm-brand"><img alt="">Dementre</a></aside>
<div id="maincontent" class="container"><div id="view"></div></div></body></html>'''
fixture = '''
<div class="zm-wrap">
 <div class="zm-header"><h2>Zapret Manager для LuCI и Web</h2><span class="zm-header-by">by StressOzz · v5.139</span>
 <div class="zm-header-links"><a>Сообщество Telegram</a><a>Web UI</a></div></div>
 <div class="zm-card zm-kv"><h3>Компоненты</h3>
 <div class="zm-row"><span class="zm-label">Zapret</span><span class="zm-badge zm-ok"><i class="zm-dot"></i>запущен</span></div>
 <div class="zm-row"><span class="zm-label">Steer</span><span class="zm-badge zm-ok">работает · через VPN</span></div>
 <div class="zm-row"><span class="zm-label">Терминал</span><span class="zm-badge zm-off">выключен</span></div>
 <div class="zm-row"><span class="zm-label">Система</span><span class="zm-badge zm-sx-info">Flow Offloading аппаратный</span></div>
 <div class="zm-row"><span class="zm-label">Служба</span><span class="zm-badge zm-bad">ошибка</span></div>
 </div>
 <div class="zm-card"><h3>Обновлять подписку</h3>
 <span class="zm-badge zm-warn"><i class="zm-dot"></i>Не в «Авто» по фразам</span>
 <div class="zm-grid"><div class="zm-tile">Не обновлять</div><div class="zm-tile zm-active">Каждые 3 часа</div></div>
 <div class="zm-node zm-sec zm-active"><span style="color:#3fb950">28 сервисов</span></div></div>
</div>
<div class="zm-dlg">
 <div class="zm-dlg-cards">
  <div class="zm-dlg-card zm-active" role="radio" aria-checked="true">
   <div class="zm-dlg-card-head"><div class="zm-dlg-card-title"><b>Steer 2.8.4</b><span>последняя версия</span></div><i class="zm-dlg-card-check"></i></div>
   <div class="zm-dlg-card-badge">Рекомендуем</div>
   <ul class="zm-dlg-card-list"><li>Актуальная версия</li><li>Плагины и обновления</li></ul>
  </div>
  <div class="zm-dlg-card zm-dlg-card-warn" role="radio" aria-checked="false">
   <div class="zm-dlg-card-head"><div class="zm-dlg-card-title"><b>Steer 2.0.5</b><span>прежняя версия</span></div><i class="zm-dlg-card-check"></i></div>
   <div class="zm-dlg-card-badge">Без обновлений</div>
   <ul class="zm-dlg-card-list"><li>Версия до перехода на плагины</li></ul>
  </div>
 </div>
</div>
<div class="example-card"><span class="badge-warning">Предупреждение</span>
 <button role="tab" aria-selected="true">Сводка</button>
 <button class="btn btn-danger">Удалить</button>
 <input type="text" value="Адрес">
</div>
<div id="dm-panel"><div class="dm-layout"><article class="dm-metric dm-rx-card">
<label>Приём</label><strong>42,8</strong></article></div></div>
<div id="dm-resources"><section class="dm-res-card"><div class="dm-ticks">100%</div><div class="dm-key">RAM</div>
<svg><path class="dm-res-in"/><path class="dm-res-out"/></svg></section></div>
<dm-test></dm-test><iframe title="Проверка" style="width:100%" srcdoc='<div class="card"><button aria-pressed="true">Сводка</button></div>'></iframe>
'''
def route(request):
    path = urlparse(request.request.url).path
    if path == '/':
        return request.fulfill(body=html,content_type='text/html')
    for base in (htdocs,args.www):
        file = base / path[1:]
        if file.is_file():
            return request.fulfill(path=file)
    request.abort()

measure = """() => {
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
    function pixel(color) {
        ctx.clearRect(0,0,1,1);
        ctx.fillStyle=color;
        ctx.fillRect(0,0,1,1);
        return Array.from(ctx.getImageData(0,0,1,1).data);
    }
    function lum(rgb) {
        const [r,g,b]=rgb.map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
        return .2126*r+.7152*g+.0722*b;
    }
    function pair(node) {
        const css=getComputedStyle(node), fg=pixel(css.color);
        let bg=pixel(css.backgroundColor);
        while (bg[3]===0 && node.parentElement) {
            node=node.parentElement;
            bg=pixel(getComputedStyle(node).backgroundColor);
        }
        const a=lum(fg),b=lum(bg);
        return {fg,bg,opacity:css.opacity,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
    }
    const result={};
    for (const selector of ['.zm-ok','.zm-off','.zm-bad','.zm-warn','.zm-sx-info','.zm-label','.zm-header-by',
        '.zm-dlg-card.zm-active li','.zm-dlg-card.zm-active .zm-dlg-card-badge',
        '.zm-dlg-card.zm-active .zm-dlg-card-title span','.zm-dlg-card.zm-active b',
        '.zm-header-links a','.zm-tile.zm-active','.zm-node span','.badge-warning','.btn-danger','[role=tab]','input','.example-card'])
        result[selector]=pair(document.querySelector(selector));
    result.shadow=pair(document.querySelector('dm-test').shadowRoot.querySelector('button'));
    result.frame=pair(document.querySelector('iframe').contentDocument.querySelector('button'));
    // Обе страницы должны использовать выбранную карточку даже после смены стиля панели.
    for (const kind of ['mist','slate','paper','oled','console','theme']) {
        document.documentElement.dataset.dmWidgets=kind;
        const card=pair(document.querySelector('.dm-metric strong'));
        const axis=pair(document.querySelector('.dm-ticks'));
        result[kind+'-label']=pair(document.querySelector('.dm-metric label'));
        result[kind+'-value']=card;
        result[kind+'-axis']=axis;
        const sample=document.querySelector('.dm-res-card');
        const style=getComputedStyle(sample);
        const bg=pixel(style.getPropertyValue(kind==='theme'?'--panel':'--w-bg'));
        if (card.bg.join()!==bg.join() || axis.bg.join()!==bg.join()) throw Error('Widget background: '+kind);
        for (const path of sample.querySelectorAll('path')) {
            const stroke=pixel(getComputedStyle(path).stroke);
            const a=lum(stroke),b=lum(bg);
            if ((Math.max(a,b)+.05)/(Math.min(a,b)+.05)<3) throw Error('Chart: '+kind+' '+path.className.baseVal);
        }
    }
    return result;
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    p = browser.new_page(viewport=dict(width=390,height=844))
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.route('**/*',route)
    p.goto('http://luci.test/')
    if args.zapret_css:
        p.add_style_tag(path=args.zapret_css)
    p.add_style_tag(content='''
        html.zm-theme-dark .zm-ok {color:#3fb950}
        .zm-warn {color:#e3b341} .zm-off {color:#a3acb7}
        .zm-tile.zm-active {background:rgba(46,160,67,.18)!important;color:#3fb950}
        .zm-dlg-card-list li {color:#b6c4df}
        .zm-dlg-card-title span {opacity:.7}
        .example-card {background:#fff;color:#ddd}
        * {transition:none!important}
    ''')
    p.evaluate("""fixture=>{
        document.documentElement.classList.add('zm-theme-dark');
        const view=document.getElementById('view');
        view.innerHTML=fixture;
        view.querySelector('dm-test').attachShadow({mode:'open'}).innerHTML='<button aria-pressed="true">Выбор</button>';
    }""",fixture)
    p.wait_for_function("""()=>document.querySelector('iframe').contentDocument?.querySelector('#dm-components')?.sheet &&
        document.querySelector('dm-test').shadowRoot.querySelector('#dm-components')?.sheet""")
    styles = p.evaluate('Object.keys(dmStyles)')
    logos = {mode:set() for mode in ['light','dark']}
    for width in [390,1366]:
        p.set_viewport_size(dict(width=width,height=900))
        for mode,skin in [(m,s) for m in logos for s in styles]:
            p.evaluate("""async ([mode,id])=>{
                document.dispatchEvent(new CustomEvent('dm-mode',{detail:mode}));
                document.dispatchEvent(new CustomEvent('dm-skin',{detail:id}));
                await document.querySelector('.dm-brand img').decode();
            }""",[mode,skin])
            logo=p.locator('.dm-brand img').get_attribute('src')
            assert p.evaluate('document.documentElement.dataset.darkmode')==str(mode=='dark').lower()
            logos[mode].add(logo)
            assert logo == p.locator('link[rel=icon]').get_attribute('href')
            assert p.evaluate("document.documentElement.classList.contains('zm-theme-dark') === (document.documentElement.dataset.darkmode==='true')")
            colors = p.evaluate(measure)
            active = colors['.zm-tile.zm-active']
            for name in ['[role=tab]','.zm-node span','.zm-dlg-card.zm-active li','.zm-dlg-card.zm-active b','shadow','frame']:
                if colors[name]['bg']!=active['bg'] or colors[name]['fg']!=active['fg']:
                    errors.append((width,mode,skin,name,colors[name],active))
            for name,item in colors.items():
                if item['ratio']<4.5 or item['bg'][3]!=255 or float(item['opacity'])<1:
                    errors.append((width,mode,skin,name,item))
            if width==390:
                print(mode,skin, round(min(c['ratio'] for c in colors.values()),2),round(active['ratio'],2))
                if args.screens:
                    p.locator('.zm-wrap').screenshot(path=args.screens/(skin+'-'+mode+'-manager.png'))
            if not p.evaluate('document.documentElement.scrollWidth <= innerWidth'):
                errors.append((width,mode,skin,'overflow'))
    assert all(len(items)==len(styles) for items in logos.values())
    browser.close()
    assert not errors, (len(errors), errors[:6])
print('Стили LuCI, логотипы и контраст проверены')
