"""Проверка формы из шаблона LuCI на разных экранах без отправки данных."""
import re
import sys
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

root = Path(sys.argv[1])
media = Path('htdocs/luci-static/dementre').resolve()
base = root / 'www/luci-static/bootstrap'
template = (root / 'usr/share/ucode/luci/template/sysauth.ut').read_text()
form = re.search(r'<form.*?</form>', template, re.S)[0]
form = re.sub(r'{%.*?%}', '', form)
for key, label in [('Authorization Required','Веб-интерфейс'),('Please enter your username and password.','Пожалуйста, введите имя пользователя и пароль.'),
                   ('Username','Имя пользователя'),('Password','Пароль'),('Log in','Войти'),('Reset','Сброс'),
                   ('Invalid username and/or password! Please try again.','Неверное имя пользователя или пароль.')]:
    form = form.replace("{{ _('"+key+"') }}", label)
form = re.sub(r'{{.*?}}', 'root', form)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page()
    page.route('http://luci.test/**', lambda route: route.fulfill(path=Path(route.request.url.split('luci.test')[1].split('?')[0])))
    page.set_content(f"""<!doctype html><html lang="ru" data-darkmode="true" data-dm-wallpaper="peaks">
        <script src="http://luci.test{media}/daylight.js"></script>
        <link rel="stylesheet" href="http://luci.test{base}/cascade.css">
        <link rel="stylesheet" href="http://luci.test{base}/mobile.css" media="(max-width:854px)">
        <link rel="stylesheet" href="http://luci.test{media}/cascade.css">
        <body class="dm-auth" data-dm-wallpaper="peaks">
        <aside id="dm-side"><a class="dm-brand"><img src="http://luci.test{media}/logo.svg">Dementre</a></aside>
        <header></header><div id="maincontent" class="container">{form}</div>
        <footer><span>OpenWrt · LuCI</span></footer></body></html>""")
    for width, height in [(320,640),(390,844),(854,480),(1024,600),(1366,768),(1920,1080)]:
        page.set_viewport_size(dict(width=width,height=height))
        for glass in (False, True):
            page.evaluate("""g=>{
                document.documentElement.dataset.darkmode=String(!g);
                document.body.classList.toggle('dm-glass',g);
                document.querySelector('.alert-message').style.display=g?'block':'none';
                document.querySelector('[name=luci_password]').focus();
            }""",glass)
            bar = page.locator("body > footer")
            assert bar.is_visible()
            page.evaluate("document.body.dataset.dmFooter = '0'")
            assert bar.is_hidden()
            assert page.locator('[name=luci_password]').is_visible()
            page.evaluate("document.body.dataset.dmFooter = '1'")
            assert bar.is_visible()
            if len(sys.argv)>2 and width in (390,1366) and not glass:
                page.screenshot(path=f'{sys.argv[2]}-{width}.png')
            assert page.evaluate("""() => {
                const box=s=>document.querySelector(s).getBoundingClientRect();
                const card=box('form'), user=box('[name=luci_username]'), pass=box('[name=luci_password]');
                return document.documentElement.scrollWidth <= innerWidth &&
                    Math.abs(box('.dm-brand').x+box('.dm-brand').width/2-innerWidth/2)<2 &&
                    Math.abs(card.x+card.width/2-innerWidth/2)<2 &&
                    pass.width >= card.width-70 && pass.width===user.width && pass.height>=44 &&
                    user.bottom < pass.top && box('.cbi-value-title').bottom <= user.top &&
                    [...document.querySelectorAll('.cbi-page-actions input')].every(e=>{
                        const b=e.getBoundingClientRect();
                        return b.left>=card.left && b.right<=card.right && b.top>pass.bottom && b.bottom<=card.bottom;
                    });
            }"""), (width,glass)
    # Обёртка логотипа не должна рисовать прямоугольник поверх рисунка.
    for width in (390, 1366):
        page.set_viewport_size(dict(width=width,height=844))
        for skin in ("win98", "andromeda", "orbit", "horizon"):
            assert page.evaluate("""skin=>{
                document.documentElement.dataset.dmWallpaper='default';
                document.dispatchEvent(new CustomEvent('dm-skin',{detail:skin}));
                const wrapper=getComputedStyle(document.getElementById('dm-side'));
                const bg=getComputedStyle(document.body,'::before').backgroundImage;
                return wrapper.backgroundColor==='rgba(0, 0, 0, 0)' &&
                    wrapper.boxShadow==='none' && wrapper.backdropFilter==='none' &&
                    bg.includes('/styles/'+skin+'.svg') && document.documentElement.scrollWidth<=innerWidth;
            }""",skin), (width,skin)
    browser.close()
print('Форма входа проверена на экранах от 320 до 1920 пикселей')
