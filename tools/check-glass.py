"""Проверка вкладки «Жидкое стекло» с локальными скриптами LuCI и имитацией UCI."""
import argparse
from pathlib import Path
from shutil import which
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("www", type=Path, help="каталог www из файловой системы OpenWrt")
www = parser.parse_args().www
htdocs = Path(__file__).resolve().parents[1] / "htdocs"
values = {".name": "main", ".type": "theme", ".index": 0, ".anonymous": False, "snow": "1"}
html = """<!DOCTYPE html><html lang="ru" data-darkmode="true">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/luci-static/bootstrap/cascade.css">
<link rel="stylesheet" href="/luci-static/bootstrap/mobile.css" media="(max-width:854px)">
<link rel="stylesheet" href="/luci-static/dementre/cascade.css">
<script>window.TR = {};</script>
<script src="/luci-static/resources/cbi.js"></script>
<body class="dm-admin" data-page="admin-dementre-settings">
<div id="maincontent" class="container">
<script src="/luci-static/resources/luci.js"></script>
<script>
const path = ['admin','dementre','settings'];
L = new LuCI({scriptname:'/cgi-bin/luci',media:'/luci-static/dementre',
    resource:'/luci-static/resources',requestpath:path,dispatchpath:path,pollinterval:5,
    ubuspath:'/ubus/',sessionid:'test',nodespec:{satisfied:true,readonly:false}});
</script>
<div id="view"><script>L.require('ui').then(ui => ui.instantiateView('dementre-settings'));</script></div>
</div></body></html>"""


def rpc(request):
    params = request.get("params", [])
    result = {}
    if len(params) >= 4:
        obj, method, args = params[1:4]
        if method == "access":
            result = {"access": True}
        elif obj == "uci" and args.get("config") == "dementre":
            if method == "get":
                result = {"values": {"main": values}}
            elif method == "set" and args["section"] == "main":
                values.update(args["values"])
    return {"jsonrpc": "2.0", "id": request["id"], "result": [0, result]}


def route(r):
    path = urlparse(r.request.url).path
    if r.request.method == "POST":
        data = r.request.post_data_json
        return r.fulfill(json=[rpc(q) for q in data] if isinstance(data, list) else rpc(data))
    if path == "/cgi-bin/luci/admin/dementre/settings":
        return r.fulfill(body=html, content_type="text/html")
    if path.startswith("/luci-static/"):
        for base in (htdocs, www):
            file = base / path[1:]
            if file.is_file():
                return r.fulfill(path=file)
    return r.fulfill(json={})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"))
    page = browser.new_page(viewport={"width": 320, "height": 844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", route)
    page.set_default_timeout(8000)
    page.goto("http://luci.test/cgi-bin/luci/admin/dementre/settings")
    tab = page.locator('li[data-tab="glass"] a')
    toggle = page.locator('div[data-tab="glass"] input[type=checkbox]')
    slider = page.get_by_role("slider", name="Прозрачность панелей")
    panel = page.locator("#cbi-dementre .cbi-section").first
    tab.click()
    expect(toggle).not_to_be_checked()
    expect(slider).to_be_disabled()
    expect(slider).to_have_value("55")
    toggle.check()
    slider.fill("0")
    opaque = panel.evaluate("e => getComputedStyle(e).backgroundColor")
    slider.fill("85")
    expect(page.locator("output")).to_have_text("85%")
    assert opaque != panel.evaluate("e => getComputedStyle(e).backgroundColor")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="Reset", exact=True).click()
    expect(toggle).not_to_be_checked()
    assert not page.locator("body.dm-glass").count()
    tab.click()
    toggle.check()
    slider.fill("70")
    page.get_by_role("button", name="Save", exact=True).click()
    page.wait_for_function("() => document.querySelector('input[type=range]')?.value === '70'")
    page.wait_for_load_state("networkidle")
    assert values["glass"] == "1" and values["transparency"] == "70" and values["snow"] == "1"
    page.reload()
    tab.click()
    expect(slider).to_have_value("70")
    expect(toggle).to_be_checked()
    toggle.uncheck()
    expect(slider).to_be_disabled()
    assert not page.locator("body.dm-glass").count()
    assert not errors, errors
    browser.close()
print("Вкладка, предпросмотр, крайние значения, сброс и сохранение прозрачности проверены")
