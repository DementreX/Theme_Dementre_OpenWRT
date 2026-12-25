"""Проверка оформления терминала и прокрутки без изменения содержимого."""
import sys
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
base=Path('htdocs/luci-static/dementre')
bootstrap=Path(sys.argv[1])/'www/luci-static/bootstrap'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=which('chromium'))
    page=browser.new_page()
    page.route('**/terminal.svg',lambda r:r.fulfill(path=base/'terminal.svg',content_type='image/svg+xml'))
    line='Fri Dec 25 04:00:04 2026 kern.info kernel: '+'OpenWrt '*80
    page.set_content(f"""<!doctype html><html data-darkmode="true"><head><base href="http://luci.test/"></head>
    <body class="dm-admin"><div id="maincontent" class="container"><div id="view"><div id="content_syslog">
    <textarea id="syslog" readonly wrap="off" style="font-size:12px" rows="8">{line}</textarea>
    </div><pre>{line}</pre><textarea rows="12">{line}</textarea><input type="text">
    <div class="CodeMirror"><pre>abc</pre></div></div></div><div class="modal"><pre>{line}</pre></div></body></html>""")
    page.add_style_tag(path=str(bootstrap/'cascade.css'))
    page.add_style_tag(content='@media(max-width:854px){'+(bootstrap/'mobile.css').read_text()+'}')
    page.add_style_tag(path=str(base/'cascade.css'))
    for width in [320,390,1366]:
        page.set_viewport_size(dict(width=width,height=820))
        for mode in ['true','false']:
            page.evaluate("m=>{document.documentElement.dataset.darkmode=m; document.body.classList.toggle('dm-glass',m==='false')}",mode)
            page.wait_for_timeout(350)
            for box in page.locator('#syslog, #view > pre, #view > textarea, .modal pre').all():
                result=box.evaluate("""el=>{
                    const css=getComputedStyle(el);
                    el.scrollLeft=80;
                    return [css.borderTopWidth,css.whiteSpace,css.backgroundImage.includes('terminal.svg'),el.clientWidth,el.scrollWidth,el.offsetWidth];
                }""")
                assert result[2] and result[1] in ("pre","preserve nowrap") and (not result[5] or result[4]>result[3]),(width,mode,box,result)
            assert page.locator('#syslog').input_value()==line
            assert page.locator('input,.CodeMirror pre').evaluate_all("els=>els.every(e=>getComputedStyle(e).borderTopWidth!=='38px')")
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),width
    browser.close()
print('Проверены окна терминала, горизонтальная прокрутка и поля ввода')
