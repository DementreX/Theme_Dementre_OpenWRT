"""Журналы и редакторы LuCI, динамический вывод плагинов и горизонтальная прокрутка."""
from argparse import ArgumentParser
from pathlib import Path
from shutil import which
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

parser = ArgumentParser()
parser.add_argument('firmware', type=Path)
parser.add_argument('--zapret-css', type=Path)
args = parser.parse_args()
base = Path('htdocs/luci-static/dementre')
bootstrap = args.firmware / 'www/luci-static/bootstrap'
line = 'Fri Dec 25 04:00:04 2026 kern.info kernel: ' + 'OpenWrt ' * 80
html = f"""<!doctype html><html lang="ru" data-dm-skin="classic" data-dm-mode="dark">
<meta charset="utf-8"><script src="/daylight.js"></script>
<link rel="stylesheet" href="/bootstrap/cascade.css">
<link rel="stylesheet" href="/bootstrap/mobile.css" media="(max-width:854px)">
<link rel="stylesheet" href="/cascade.css">
<link rel="stylesheet" id="dm-components" href="/components.css">
<script defer src="/components.js"></script>
<body class="dm-admin" data-dm-wallpaper="default">
<div id="maincontent" class="container"><div id="view">
<div id="content_syslog"><textarea id="syslog" readonly wrap="off" rows="8">{line}</textarea></div>
<pre>{line}</pre><textarea rows="12">{line}</textarea><input type="text">
<div class="log-container"><div class="log-viewer">
<div role="log"><span class="log-line">{line}</span></div></div></div>
<div data-dm-terminal>{line}</div>
<div class="CodeMirror"><pre>abc</pre></div><div class="xterm"><textarea readonly></textarea></div>
<div class="zm-wrap"></div></div></div><div class="modal"><pre>{line}</pre></div>
<div id="zm-toast-container">
<div class="zm-toast zm-toast-warning zm-toast-show">
<span class="zm-toast-icon"></span><span class="zm-toast-text">Перезапускаем sTGWS</span></div>
<div class="zm-toast zm-toast-info zm-toast-show"><span class="zm-toast-icon"></span>Готово</div>
<div class="zm-toast zm-toast-error zm-toast-show"><span class="zm-toast-icon"></span>Ошибка</div>
<div class="zm-toast zm-toast-busy zm-toast-show"><span class="zm-toast-spin"></span>
<span class="zm-toast-text"><span class="zm-toast-main">Обновление</span>
<span class="zm-toast-sub">{'example.org/' * 6}</span></span></div>
</div>
</body></html>"""


def route(request):
    path = urlparse(request.request.url).path
    if path == '/':
        return request.fulfill(body=html, content_type='text/html')
    folder = bootstrap if path.startswith('/bootstrap/') else base
    file = folder / Path(path).name
    if file.is_file():
        return request.fulfill(path=file)
    request.abort()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page()
    page.route('**/*', route)
    page.goto('http://luci.test/')
    if args.zapret_css:
        page.add_style_tag(path=args.zapret_css)
    # Приложения добавляют свои правила и узлы уже после загрузки LuCI.
    page.add_style_tag(content="""
        * { transition:none !important; }
        .zm-log { display:none; white-space:pre-wrap; overflow-x:hidden; min-height:130px; max-height:185px; }
        .zm-log.zm-show { display:block; }
        .zm-log-step,.log-line { white-space:pre-wrap; overflow-wrap:anywhere; }
        .zm-log-bar { position:sticky; top:16px; height:0; }
        .zm-log-min { position:absolute; top:-8px; right:-8px; }
        .zm-log.zm-log-collapsed { min-height:0; max-height:none; overflow:hidden; }
        .zm-log-collapsed > div:not(.zm-log-bar):not(:last-child) { display:none; }
        .zm-config-editor { min-height:320px; }
        #zm-toast-container { position:fixed; right:20px; top:20px; display:flex; flex-direction:column; max-width:520px; }
        .zm-toast { display:flex; }
        html.zm-theme-dark .zm-toast { background:white; color:black; }
    """)
    page.evaluate("""line=>{
        document.querySelector('.zm-wrap').innerHTML =
            '<textarea class="zm-config-editor"></textarea><pre class="zm-log"></pre>' +
            '<pre class="zm-log zm-show"><div class="zm-log-bar">' +
            '<button type="button" class="zm-log-min" title="Свернуть вывод">_</button></div>' +
            ('<div class="zm-log-step">'+line+'</div>').repeat(20) +
            '<div><span class="zm-log-msg-ok">Готово</span></div></pre>';
        document.querySelector('.zm-config-editor').value=line;
        const log=document.querySelector('.zm-show');
        log.querySelector('button').onclick=()=>log.classList.toggle('zm-log-collapsed');
    }""", line)
    skins = page.evaluate('Object.keys(dmStyles)')
    for width in [320, 390, 1366]:
        page.set_viewport_size(dict(width=width, height=820))
        for skin, mode in [(name,'dark') for name in skins] + [('classic','light')]:
            result = page.evaluate("""([skin,mode])=>{
                document.body.classList.toggle('dm-glass',mode==='light');
                document.dispatchEvent(new CustomEvent('dm-mode',{detail:mode}));
                document.dispatchEvent(new CustomEvent('dm-skin',{detail:skin}));
                const get=s=>document.querySelector(s), css=e=>getComputedStyle(e);
                const title=e=>css(e).backgroundImage.includes('terminal.svg');
                for (const el of document.querySelectorAll('#syslog, #view > pre, #view > textarea, .modal pre, .zm-config-editor, [role=log], [data-dm-terminal]')) {
                    el.scrollLeft=80;
                    if (!title(el) || !['pre','preserve nowrap'].includes(css(el).whiteSpace) ||
                        (el.offsetWidth && !el.scrollLeft)) return el.outerHTML.slice(0,55);
                }
                if (Array.from(document.querySelectorAll('input,.CodeMirror pre,.xterm textarea,.log-container,.log-viewer')).some(title))
                    return 'editor or nested title';
                const log=get('.zm-show'), bar=get('.zm-log-bar'), button=get('.zm-log-min');
                if (get('.zm-log:not(.zm-show)').offsetHeight || get('.zm-config-editor').offsetHeight<320)
                    return 'visibility or editor height';
                // Сравниваем с палитрой на странице, а не с фиксированными цветами плагина.
                const probe=document.createElement('span');
                probe.style.cssText='background:var(--dm-float,var(--panel));color:var(--ink);' +
                    'font-family:var(--dm-font,system-ui,sans-serif);border-radius:var(--dm-radius,13px)';
                document.body.append(probe);
                for (const toast of document.querySelectorAll('.zm-toast')) {
                    const style=css(toast);
                    if (style.backgroundImage!=='none' || style.backgroundColor!==css(probe).backgroundColor ||
                        style.color!==css(probe).color || style.fontFamily!==css(probe).fontFamily ||
                        style.borderRadius!==css(probe).borderRadius || toast.scrollWidth>toast.clientWidth ||
                        toast.getBoundingClientRect().left<0) return 'toast style or width';
                }
                for (const [kind,token] of [['info','ok'],['error','error'],['warning','warning'],['busy','info']]) {
                    probe.style.color='var(--dm-'+token+')';
                    const indicator=css(get('.zm-toast-'+kind+' > span'));
                    if ((kind==='busy'?indicator.borderTopColor:indicator.color)!==css(probe).color)
                        return 'indicator '+kind;
                }
                probe.remove();
                if (get('.zm-toast-warning').offsetHeight>52) return 'toast header';
                if (!title(bar) || title(log) ||
                    css(log).backgroundColor!=='rgb(25, 25, 28)' || css(button).backgroundImage!=='none' ||
                    css(button).backgroundColor!=='rgba(0, 0, 0, 0)') return 'terminal chrome';
                if (get('.zm-log-step').offsetHeight > 25) return 'wrapped';
                const rect=el=>el.getBoundingClientRect();
                log.scrollTop=log.scrollLeft=0;
                const start=rect(button);
                log.scrollTop=log.scrollHeight;
                log.scrollLeft=log.scrollWidth;
                const end=rect(button);
                if (!log.scrollTop || !log.scrollLeft || Math.abs(start.x-end.x)>1 || Math.abs(start.y-end.y)>1 ||
                    end.right>rect(log).right || end.bottom>rect(bar).bottom) return 'scrolled controls';
                button.click();
                if (get('.zm-log-step').offsetHeight || !get('.zm-log-msg-ok').offsetHeight ||
                    css(log).overflowX!=='hidden') return 'collapsed';
                button.click();
                if (css(log).overflowX!=='auto') return 'expanded';
                if (document.documentElement.scrollWidth>innerWidth) return 'page overflow';
                return 'ok';
            }""", [skin,mode])
            assert result == 'ok', (width,skin,mode,result)
            assert page.locator('#syslog').input_value() == line
    browser.close()
print('Проверены окна терминала, горизонтальная прокрутка, сворачивание и поля ввода')
