"""Проверка описания формы пароля с родными шаблонизатором и модулями LuCI."""
import json
import subprocess
import sys
from pathlib import Path
from shutil import which
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

root = Path(sys.argv[1]).resolve()
header = Path('ucode/template/themes/dementre/header.ut').read_text()
scripts = header[header.index('<script src="{{ dispatcher.build_url(\'admin/translations\''):header.index('</head>')]
ucode = [root/'lib/ld-musl-x86_64.so.1', '--library-path', f'{root}/lib:{root}/usr/lib',
         root/'usr/bin/ucode']
source = 'Changes the administrator password for accessing the device'
translation = 'Здесь можно изменить пароль администратора для доступа к маршрутизатору.'
menu = json.loads((root/'usr/share/luci/menu.d/luci-mod-system.json').read_text())


def render(lang, path='admin/system/admin/password'):
    preamble = """{% const signedIn=true, resource='/luci-static/resources', pkgs_update_time=1;
        const dispatcher={lang: language, build_url: () => '/translations.js'}; %}"""
    data = json.dumps({'language':lang, 'dispatched':menu[path]})
    return subprocess.check_output([*ucode, '-D', data, '-T', '-'], input=preamble + scripts, text=True)


def route(r):
    path = urlparse(r.request.url).path
    if path == '/':
        return r.fulfill(body=html, content_type='text/html')
    if path == '/translations.js':
        return r.fulfill(body='window.TR=' + json.dumps(catalog), content_type='application/javascript')
    if r.request.method == 'POST':
        data = r.request.post_data_json
        def reply(q):
            return {'jsonrpc':'2.0', 'id':q['id'], 'result':[0, {}]}
        return r.fulfill(json=[reply(q) for q in data] if isinstance(data, list) else reply(data))
    file = root/'www'/path[1:]
    if path.startswith('/luci-static/') and file.is_file():
        return r.fulfill(path=file)
    r.abort()


assert source not in render('ru', 'admin/system/admin/dropbear')
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    page = browser.new_page()
    page.route('**/*', route)
    page.add_script_tag(path=root/'www/luci-static/resources/cbi.js')
    key = page.evaluate('s=>sfh(s)', source)
    for lang, existing, expected in [('ru', '', translation), ('ru-RU', source, translation),
                                      ('ru', 'Штатный перевод', 'Штатный перевод'), ('en', '', source)]:
        catalog = {key: existing} if existing else {}
        html = '<!doctype html><html lang="' + lang + '"><meta charset="utf-8">' + render(lang) + """
            <body><div id="maincontent">
            <script src="/luci-static/resources/luci.js"></script>
            <script>
            const path = ['admin','system','admin','password'];
            L = new LuCI({scriptname:'/cgi-bin/luci',media:'/luci-static/dementre',
                resource:'/luci-static/resources',requestpath:path,dispatchpath:path,pollinterval:5,
                ubuspath:'/ubus/',sessionid:'test',nodespec:{satisfied:true,readonly:false}});
            </script>
            <div id="view"><script>L.require('ui').then(ui => ui.instantiateView('system/password'));</script></div>
            </div></body></html>"""
        page.goto('http://luci.test/')
        expect(page.locator('.cbi-map-descr')).to_have_text(expected)
    browser.close()
print('Перевод описания пароля и приоритет языкового пакета проверены')
