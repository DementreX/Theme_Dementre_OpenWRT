"""Проверка оформления с локальными скриптами LuCI и имитацией UCI."""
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
<link id="dm-components" rel="stylesheet" href="/luci-static/dementre/components.css">
<link rel="stylesheet" href="/luci-static/dementre/widgets.css">
<script src="/luci-static/dementre/daylight.js"></script>
<script defer src="/luci-static/dementre/components.js"></script>
<script>window.TR = {};</script>
<script src="/luci-static/resources/cbi.js"></script>
<body class="dm-admin" data-page="admin-dementre-settings">
<nav id="topmenu" style="position:fixed;left:-500px">
<details open><summary><svg data-dm-tone="1"></svg>Система</summary>
<a aria-current="page"><svg data-dm-tone="1"></svg>Обзор</a></details></nav>
<div id="maincontent" class="container">
<script src="/luci-static/resources/luci.js"></script>
<script>
TR[sfh('Save & Apply')] = 'Сохранить и применить';
TR[sfh('Apply unchecked')] = 'Применить без проверки';
const path = ['admin','dementre','settings'];
L = new LuCI({scriptname:'/cgi-bin/luci',media:'/luci-static/dementre',
    resource:'/luci-static/resources',requestpath:path,dispatchpath:path,pollinterval:5,
    ubuspath:'/ubus/',sessionid:'test',nodespec:{satisfied:true,readonly:false}});
</script>
<div id="view"><script>L.require('ui').then(ui => ui.instantiateView('dementre-settings'));</script></div>
</div><footer><span>OpenWrt · LuCI</span></footer></body></html>"""


photo_calls = []

def rpc(request):
    params = request.get("params", [])
    result = {}
    if len(params) >= 4:
        obj, method, args = params[1:4]
        if obj == "dementre.wallpaper":
            photo_calls.append(method)
            result = {"begin":{"status":"ready","token":"a"*32}, "append":{"status":"appended"},
                      "replace":{"status":"saved","color":"#bc44a9","revision":"b"*64},
                      "remove":{"status":"removed"}}[method]
        elif method == "access":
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


def check_indicators(browser):
    # LuCI загружает меню раньше формы. При создании поля выбора профиля
    # форма заново рисует раздел «Службы», включая закреплённые приложения.
    menu = """<aside id="dm-side"><a class="dm-brand"><img alt="">Dementre</a>
    <nav id="topmenu" data-indicators="1" data-icon-style="neon"></nav></aside>
    <header><button id="dm-toggle">Меню</button><span id="dm-path"></span></header>"""
    init = """window.dmMountEffects=()=>{};
    L.require('ui').then(async ui=>{
        const item=(title,children)=>({title,children,satisfied:true});
        const zm=item('Zapret Manager',{
            dashboard:item('Дашборд'),strategy:item('Zapret'),steer:item('Steer'),hosts:item('Hosts'),
            adblock:item('Блокировка рекламы'),tgproxy:item('TG WS Proxy'),podkoplite:item('PodKapot')
        });
        ui.menu.menu=item('LuCI',{admin:item('Admin',{
            status:item('Статус',{overview:item('Обзор'),logs:item('Системный журнал')}),
            system:item('Система',{admin:item('Администрирование')}),
            network:item('Сеть',{network:item('Интерфейсы'),wireless:item('Беспроводная сеть')}),
            vpn:item('VPN',{openvpn:item('OpenVPN')}),'dementre-resources':item('Мониторинг ресурсов'),
            'dementre-stats':item('Статистика'),logout:item('Выйти'),
            services:item('Службы',{'zapret-manager':zm,dns:item('DNS')}),
            dementre:item('Dementre',{settings:item('Настройки темы')})
        })});
        ui.menu.load=()=>Promise.resolve(ui.menu.menu);
        await L.require('menu-dementre');
        await ui.instantiateView('dementre-settings');
    });"""
    template = html[:html.index('<nav id="topmenu"')] + menu + html[html.index('</nav>')+6:]
    template = template.replace("L.require('ui').then(ui => ui.instantiateView('dementre-settings'));",init)
    calls = []
    def fixture(r):
        if r.request.method=='POST':
            def respond(q):
                if q.get('params',[])[1:3]==['zapret-manager','health']:
                    calls.append(q['id'])
                    dots=dict(zapret=1,steer=1,hosts=0,adblock=4,tg=2,podkop=1)
                    return dict(jsonrpc='2.0',id=q['id'],result=[0,dict(dots=dots)])
                if q.get('params',[])[1:3]==['uci','get'] and q['params'][3].get('config')=='dementre':
                    data={'.name':'main','.type':'theme','.index':0,'icon_style':'neon','indicators':'1'}
                    return dict(jsonrpc='2.0',id=q['id'],result=[0,{'values':{'main':data}}])
                return rpc(q)
            data=r.request.post_data_json
            return r.fulfill(json=[respond(q) for q in data] if isinstance(data,list) else respond(data))
        if r.request.resource_type=='document':
            return r.fulfill(body=template, content_type='text/html')
        return route(r)
    p = browser.new_page(viewport=dict(width=390,height=844))
    p.set_default_timeout(8000)
    p.route('**/*',fixture)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.goto('http://luci.test/cgi-bin/luci/admin/dementre/settings')
    scope=p.locator('#dm-menu-scope')
    expect(scope).to_have_count(1)
    group=p.locator('#dm-zapret-menu')
    toggle=p.locator('#dm-toggle')
    toggle.click()
    group.locator('summary').click()
    def state(key,expected):
        link=group.locator(f'[data-dm-component="{key}"]')
        expect(link).to_have_attribute('data-dm-state',expected,timeout=5000)
        assert link.evaluate("""e=>{const dot=getComputedStyle(e,'::after');
            return dot.width==='8px' && dot.backgroundColor!=='rgba(0, 0, 0, 0)' && dot.content!=='none'}""")
    state('steer','running')
    state('tg','warning')
    state('adblock','stopped')
    state('podkop','running')
    expect(group.locator('[data-dm-state]')).to_have_count(5)
    assert len(calls)==1
    p.keyboard.press('Escape')
    expect(group.locator('[data-dm-state]')).to_have_count(0)
    scope.select_option('personal', force=True)
    toggle.click()
    group.locator('summary').click()
    state('zapret','running')
    p.evaluate("window.dispatchEvent(new CustomEvent('zm:health',{detail:{dots:{steer:4}}}))")
    state('steer','stopped')
    p.keyboard.press('Escape')
    p.set_viewport_size(dict(width=1366,height=850))
    flag=p.locator('[data-name=indicators] input[type=checkbox]')
    flag.uncheck()
    expect(group.locator('[data-dm-state]')).to_have_count(0)
    count=len(calls)
    group.locator('summary').click()
    group.locator('summary').click()
    p.evaluate("window.dispatchEvent(new CustomEvent('zm:health',{detail:{dots:{steer:1}}}))")
    expect(group.locator('[data-dm-state]')).to_have_count(0)
    assert len(calls)==count
    flag.check()
    state('steer','running')
    assert len(calls)==count+1
    for pin in (False,True):
        p.locator('#dm-services').evaluate('e=>e.click()')
        p.locator('.dm-menu-list').get_by_text('Zapret Manager',exact=True).click()
        p.locator('.dm-menu-actions .cbi-button-apply').click()
        expect(group).to_have_count(int(pin))
    group.locator('summary').click()
    state('steer','running')
    assert len(calls)==count+2
    # Те же ссылки и права, без повторного построения дерева навигации.
    p.locator('li[data-tab="sidebar"] a').click()
    top=p.get_by_role('radio',name='На ПК — Сверху')
    mobile_top=p.get_by_role('radio',name='На телефоне — Сверху')
    mobile_side=p.get_by_role('radio',name='На телефоне — Слева')
    expect(mobile_side).to_be_checked()
    top.check()
    expect(group).not_to_have_attribute('open','')
    group.locator('summary').click()
    state('steer','running')
    def in_view(item):
        return item.evaluate('''e=>{
            const b=e.getBoundingClientRect();
            return b.width>0 && b.height>0 && b.left>=0 && b.right<=innerWidth &&
                b.top>=0 && b.bottom<=innerHeight && e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
        }''')
    assert in_view(group.locator('[data-dm-component=steer]'))
    p.keyboard.press('Escape')
    expect(group.locator('summary')).to_be_focused()
    p.keyboard.press('ArrowDown')
    expect(group.locator('.dm-submenu a').first).to_be_focused()
    p.locator('#dm-path').click()
    expect(group.locator('.dm-submenu')).to_be_hidden()
    p.set_viewport_size(dict(width=390,height=844))
    toggle.click()
    assert p.locator('#dm-side').evaluate('e=>e.offsetWidth<innerWidth')
    p.keyboard.press('Escape')
    mobile_top.check()
    toggle.click()
    group.locator('summary').click()
    state('steer','running')
    assert in_view(group.locator('[data-dm-component=steer]'))
    dropdown = p.locator('#dm-side')
    for width,height in [(390,844),(320,568),(844,390)]:
        p.set_viewport_size(dict(width=width,height=height))
        assert dropdown.evaluate('''e=>{
            const b=e.getBoundingClientRect();
            return b.top>=document.querySelector('header').getBoundingClientRect().bottom &&
                b.left>0 && b.right<innerWidth && b.height>0 && b.height<=innerHeight/2+1 &&
                e.scrollHeight>e.clientHeight && e.scrollWidth<=e.clientWidth;
        }'''),(width,height)
    y=p.evaluate('scrollY')
    dropdown.evaluate('e=>e.scrollTop=e.scrollHeight')
    assert in_view(p.locator('#topmenu > a').last)
    assert p.evaluate('scrollY')==y
    p.mouse.click(180,360)
    expect(dropdown).to_be_hidden()
    p.set_viewport_size(dict(width=390,height=844))
    mobile_side.check()
    toggle.click()
    assert p.locator('#dm-side').evaluate('e=>e.offsetWidth<innerWidth')
    p.set_viewport_size(dict(width=1021,height=844))
    expect(toggle).to_have_attribute('aria-expanded','false')
    expect(top).to_be_checked()
    expect(p.locator('#topmenu')).to_have_css('display','flex')
    p.set_viewport_size(dict(width=1020,height=844))
    expect(toggle).to_be_visible()
    expect(p.locator('#dm-side')).to_be_hidden()
    toggle.click()
    assert p.locator('#dm-side').evaluate('e=>e.offsetWidth===250')
    assert not errors,errors
    p.close()
    print('Индикаторы ЗМ после открытия настроек, смены профиля и закрепления проверены')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"))
    check_indicators(browser)
    # Обновление со старого общего верхнего меню. Меняем только ПК.
    values['menu_position']='top'
    page = browser.new_page(viewport={"width": 320, "height": 844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", route)
    page.set_default_timeout(8000)
    page.goto("http://luci.test/cgi-bin/luci/admin/dementre/settings")
    toggle = page.locator('[data-name="glass"] input[type=checkbox]')
    slider = page.get_by_role("slider", name="Прозрачность панелей")
    panel = page.locator('.dm-appearance-block:has([data-name="glass"])')
    container = page.locator("#cbi-dementre > .cbi-section")
    def check_blocks():
        assert container.evaluate("""e => {
            const css = getComputedStyle(e);
            return css.backgroundColor === 'rgba(0, 0, 0, 0)' && css.backgroundImage === 'none'
                && css.boxShadow === 'none' && css.borderTopWidth === '0px';
        }""")
        for tab, count in [('appearance', 4), ('graphics', 5), ('sidebar', 6)]:
            cards = page.locator(f'#cbi-dementre-main > [data-tab="{tab}"] > :is(.dm-appearance-block, .cbi-value)')
            assert cards.count() == count
            assert cards.evaluate_all("""els => els.every(e =>
                getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)')""")
    check_blocks()
    # Отступ отсчитывается от края контента с учётом видимой боковой панели.
    def check_width():
        assert page.evaluate("""() => {
            const main = document.querySelector('#maincontent');
            const left = parseFloat(getComputedStyle(document.body).paddingLeft);
            const gutter = parseFloat(getComputedStyle(main).paddingLeft);
            const right = document.documentElement.clientWidth - gutter;
            const update = document.createElement('div');
            update.className = 'cbi-section dm-update';
            document.querySelector('#view').append(update);
            const items = document.querySelectorAll('#cbi-dementre, #cbi-dementre .cbi-tabmenu, #cbi-dementre-main > [data-tab] > :is(.dm-appearance-block,.cbi-value), #view > .cbi-page-actions, .dm-update');
            const aligned = [...items].every(item => {
                const b=item.getBoundingClientRect();
                return !b.width || (Math.abs(b.left-left-gutter)<1 && Math.abs(b.right-right)<1);
            });
            update.remove();
            return aligned && document.documentElement.scrollWidth <= innerWidth;
        }"""), page.viewport_size

    # Панель настроек и комбинированная кнопка LuCI с русскими подписями в меню.
    actions = page.locator('#view > .cbi-page-actions')
    for width in (320, 390, 701, 1366, 1920, 2560):
        page.set_viewport_size({"width":width, "height":844})
        check_width()
        assert actions.evaluate("""bar => {
            const rect = el => el.getBoundingClientRect();
            const card = rect(document.querySelector('.dm-appearance-block:has([data-name=glass])'));
            const box = rect(bar);
            const [apply, save, reset] = Array.from(bar.children, rect);
            const left = box.left + bar.clientLeft + parseFloat(getComputedStyle(bar).paddingLeft);
            return Math.abs(card.left-box.left) < 1 && Math.abs(card.right-box.right) < 1
                && Math.abs(apply.left-left) < 1 && rect(bar.querySelector('.open')).width >= 44
                && [apply, save, reset].every(r => r.height >= 44 && r.right <= box.right)
                && save.top === reset.top && save.right < reset.left
                && (innerWidth > 700 ? apply.top === save.top && apply.right < save.left : apply.bottom < save.top);
        }"""), f"Settings actions at {width}px"
        actions.locator('.open').click()
        menu = actions.locator('ul.dropdown')
        expect(menu).to_be_visible()
        assert menu.evaluate("""e => {
            const r = e.getBoundingClientRect();
            return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
        }"""), width
        page.keyboard.press('Escape')
        expect(menu).to_be_hidden()
    page.set_viewport_size({"width":320, "height":844})
    def tab(name):
        page.locator(f'li[data-tab="{name}"] a').click()
    # Общие стили, анимация, корректное отображение раскрытого раздела.
    tab('sidebar')
    nav = page.locator('#topmenu')
    motion = page.locator('[data-name="icon_motion"] input[type=checkbox]')
    expect(nav).to_have_attribute('data-icon-style','classic')
    expect(motion).not_to_be_checked()
    pc_top=page.get_by_role('radio',name='На ПК — Сверху')
    pc_side=page.get_by_role('radio',name='На ПК — Слева')
    phone_top=page.get_by_role('radio',name='На телефоне — Сверху')
    phone_side=page.get_by_role('radio',name='На телефоне — Слева')
    expect(pc_top).to_be_checked()
    expect(phone_top).to_be_checked()
    page.set_viewport_size({"width":1920,"height":1080})
    for name in ('sidebar','styles','widgets','graphics','appearance','sidebar'):
        tab(name)
        check_width()
    expect(page.locator('.dm-icon-demo svg')).to_have_count(36)
    for width,columns in [(320,1),(390,2),(768,3),(1024,4),(1366,6)]:
        page.set_viewport_size({"width":width, "height":844})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.locator('.dm-icon-demo').evaluate_all('els => els.every(e => e.clientWidth > 0 && e.scrollWidth <= e.clientWidth)')
        assert page.locator('.dm-icon-styles').evaluate("e => getComputedStyle(e).gridTemplateColumns.split(' ').length") == columns, width
    for style in ('bold','duo','colors','neon','frames','retro','circles','stickers','glass','gradient','tiles'):
        page.locator(f'[data-name="icon_style"] input[value="{style}"]').check()
        expect(nav).to_have_attribute('data-icon-style',style)
        sample = page.locator(f'.dm-icon-demo[data-icon-style="{style}"] svg').nth(1)
        prop = 'strokeWidth' if style == 'bold' else 'color'
        assert nav.locator('summary svg').evaluate('e=>getComputedStyle(e).'+prop) == sample.evaluate('e=>getComputedStyle(e).'+prop), style
    motion.check()
    expect(nav.locator('a svg')).to_have_css('animation-name','dm-icon-pulse')
    page.emulate_media(reduced_motion="reduce")
    expect(nav.locator('a svg')).to_have_css('animation-name','none')
    page.emulate_media(reduced_motion="no-preference")
    pc_side.check()
    expect(page.locator('body')).to_have_attribute('data-dm-menu','side')
    expect(page.locator('body')).to_have_attribute('data-dm-menu-mobile','top')
    previous = motion.element_handle()
    page.get_by_role('button',name='Save',exact=True).click()
    page.wait_for_function('e => !e.isConnected',arg=previous)
    assert values['menu_position']=='side' and values['menu_position_mobile']=='top',values
    assert values['icon_style']=='tiles' and values['icon_motion']=='1'
    page.reload()
    tab('sidebar')
    expect(pc_side).to_be_checked()
    expect(phone_top).to_be_checked()
    # Профили загружаются с роутера без данных из предыдущего браузера.
    other = browser.new_page(viewport=dict(width=390,height=844))
    other.route('**/*',route)
    other.goto(page.url)
    other.locator('li[data-tab="sidebar"] a').click()
    expect(other.get_by_role('radio',name='На телефоне — Сверху')).to_be_checked()
    expect(other.get_by_role('radio',name='На ПК — Слева')).to_be_checked()
    other.close()
    phone_side.check()
    page.get_by_role('button',name='Reset',exact=True).click()
    tab('sidebar')
    expect(phone_top).to_be_checked()
    # Меняем только мобильное меню.
    phone_side.check()
    previous = phone_side.element_handle()
    page.get_by_role('button',name='Save',exact=True).click()
    page.wait_for_function('e => !e.isConnected',arg=previous)
    assert values['menu_position']=='side' and values['menu_position_mobile']=='side'
    tab('sidebar')
    expect(nav).to_have_attribute('data-icon-style','tiles')
    expect(motion).to_be_checked()
    page.set_viewport_size({"width":320,"height":844})
    expect(page.locator('li[data-tab="graphics"] a')).to_have_text('Графика')
    assert page.locator('#cbi-dementre-main > [data-tab="graphics"] .dm-appearance-block h3').all_text_contents() == ['Фоны','Цветовая гамма','Кнопки','Тумблеры','Переключатели вариантов']
    assert page.locator('#cbi-dementre-main > [data-tab="appearance"] [data-name="wallpaper"]').count() == 0
    tab('graphics')
    # Реальный CBI.DummyValue с длинной подписью и нативным file input.
    for width in (320, 375, 390, 430, 700, 1024):
        page.set_viewport_size({"width": width, "height": 844})
        row = page.locator('[data-name="_own_wallpaper"]')
        assert row.evaluate("""e => {
            const row = e.getBoundingClientRect();
            const title = e.querySelector('.cbi-value-title').getBoundingClientRect();
            const desc = e.querySelector('.cbi-value-description').getBoundingClientRect();
            const controls = e.querySelector('.dm-own-wallpaper').getBoundingClientRect();
            const file = e.querySelector('input[type=file]').getBoundingClientRect();
            const button = e.querySelector('button').getBoundingClientRect();
            return title.width >= row.width * .9 && desc.width >= row.width * .9
                && controls.width <= row.width + 1
                && file.right <= row.right + 1 && button.right <= row.right + 1
                && (innerWidth > 700 || button.top >= file.bottom);
        }"""), f"Wallpaper layout at {width}px"
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    page.set_viewport_size({"width": 320, "height": 844})
    tab("appearance")
    root = page.locator("html")
    # Старые конфигурации не содержат параметра footer.
    bar = page.locator("body > footer")
    show_bar = page.locator('[data-name="footer"] input[type=checkbox]')
    expect(show_bar).to_be_checked()
    expect(bar).to_be_visible()
    show_bar.uncheck()
    expect(bar).to_be_hidden()
    expect(page.get_by_role("button", name="Save", exact=True)).to_be_visible()
    tab("widgets")
    expect(page.locator('.dm-sample')).to_have_count(11)
    for name in ['mist','slate','paper','oled','theme','console']:
        page.locator(f'[data-name="widget_style"] input[value="{name}"]').check()
        expect(root).to_have_attribute('data-dm-widgets',name)
        sample=page.locator('[data-name="chart_style"] .dm-sample').first
        expect(sample).to_have_attribute('data-dm-widgets',name)
        expect(sample).to_be_visible()
    for name in ['area','line','contrast','theme','steps']:
        page.locator(f'[data-name="chart_style"] input[value="{name}"]').check()
        expect(root).to_have_attribute('data-dm-charts',name)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert 'H' in page.locator('[data-name=widget_style] .dm-sample-rx').first.get_attribute('d')
    tab("styles")
    expect(page.locator(".dm-mini")).to_have_count(19)
    for label,mode,dark in [('Светлая','light','false'),('Время суток','auto',None),('Тёмная','dark','true')]:
        page.locator('.dm-skin-modes').get_by_role('button',name=label).click()
        expect(root).to_have_attribute('data-dm-mode',mode)
        if dark: expect(root).to_have_attribute('data-darkmode',dark)
        assert page.evaluate('''() => Object.entries(dmStyles).every(([id,s])=>{
            const tile=document.querySelector('[data-skin="'+id+'"] .dm-mini');
            const css=getComputedStyle(tile);
            return ['sidebar','panel','ink','accent','row'].every(k=>css.getPropertyValue('--mini-'+k).trim()===s[k]);
        })''')
    for skin in "win98 mac9 xp matrix amber fluent sonoma material paper solarized synthwave nord dracula catppuccin gruvbox andromeda orbit horizon classic".split():
        page.locator(f'[data-name=skin] input[value="{skin}"]').check(timeout=2500)
        expect(root).to_have_attribute("data-dm-skin",skin)
        assert page.evaluate("""() => {
            const buttons=document.querySelectorAll('.dm-skin-modes button');
            const selected=[...buttons].filter(b=>b.ariaPressed==='true');
            return selected.length===1 && [...buttons].every(b=>b===selected[0] ||
                getComputedStyle(b).backgroundColor!==getComputedStyle(selected[0]).backgroundColor);
        }"""),skin
        expect(bar).to_be_hidden()
        assert page.evaluate("""async id=>{
            const file='/luci-static/dementre/wallpapers/styles/'+id+'.svg';
            const img=new Image();
            img.src=file;
            await img.decode();
            const tile=document.querySelector('[data-skin="'+id+'"] .dm-mini');
            return img.naturalWidth>0 && getComputedStyle(document.body,'::before').backgroundImage.includes(file)
                && getComputedStyle(tile).backgroundImage.includes(file)
                && getComputedStyle(document.querySelector('.dm-wallpapers [data-dm-wallpaper=default] > span'),'::before').backgroundImage.includes(file);
        }""",skin),skin
        if skin != 'classic':
            assert page.evaluate("""id=>{
                const card=document.createElement('div');
                card.className='plugin-card';
                document.querySelector('#view').append(card);
                const css=getComputedStyle(card), style=window.dmStyles[id];
                const ok=css.borderTopLeftRadius===style.radius+'px' &&
                    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()===style.accent;
                card.remove();
                return ok;
            }""",skin),skin
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),skin
    tab("appearance")
    mode = page.locator('[data-name="mode"] input:checked' )
    expect(mode).to_have_value("dark")
    page.get_by_role("radio", name="Светлая").check()
    expect(root).to_have_attribute("data-darkmode", "false")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    tab('graphics')
    # Выбор файла и сброс не должны изменять изображение на роутере.
    custom = page.locator('.dm-wallpapers input[value="custom"]')
    expect(custom).to_be_disabled()
    photo = {"name":"фон.png", "mimeType":"image/png", "buffer":page.screenshot()}
    def upload():
        page.locator('input[type=file]').set_input_files(photo)
        expect(custom).to_be_checked()
        assert "data:image/jpeg" in page.evaluate("getComputedStyle(document.body,'::before').backgroundImage")
    def reset():
        page.get_by_role("button", name="Reset", exact=True).click()
        tab('graphics')
    upload()
    reset()
    expect(bar).to_be_visible()
    expect(custom).to_be_disabled()
    assert not photo_calls
    expect(root).to_have_attribute('data-dm-widgets','theme')
    expect(root).to_have_attribute('data-dm-charts','theme')
    tab('widgets')
    page.locator('[data-name=widget_style] input[value=console]').check()
    page.locator('[data-name=chart_style] input[value=steps]').check()
    tab('graphics')
    upload()
    previous = custom.element_handle()
    page.get_by_role("button", name="Save", exact=True).click()
    page.wait_for_function("input => !input.isConnected", arg=previous)
    page.wait_for_load_state("networkidle")
    expect(custom).to_be_checked()
    expect(root).to_have_attribute("data-dm-custom-revision","b"*64,timeout=12000)
    page.wait_for_load_state("networkidle")
    assert photo_calls[0]=="begin" and "append" in photo_calls and photo_calls[-1]=="replace"
    # Фон Dementre сохраняется при переходе к другому стилю.
    def choose_skin(name):
        tab('styles')
        page.locator(f'[data-name=skin] input[value="{name}"]').check()
        tab('graphics')
    motion=page.locator('[data-name="wallpaper_motion"] input[type=checkbox]')
    def background():
        return page.evaluate("getComputedStyle(document.body,'::before').backgroundImage")
    scene=page.locator('#dm-scene')
    def playing(skin):
        expect(scene).to_have_attribute('data-skin', skin)
        expect(scene.locator('svg[data-animated]')).to_have_count(1)
        assert scene.evaluate("""el=>{
            const svg = el.shadowRoot.querySelector('svg');
            const rect=svg.getBoundingClientRect();
            const tile=document.querySelector('[data-skin="'+el.dataset.skin+'"] .dm-mini');
            const animations=svg.getAnimations({subtree:true});
            return animations.length>0 && animations.every(a=>a.playState==='running') &&
                rect.left<=1 && rect.right>=innerWidth-1 && rect.height>=innerHeight-1 &&
                getComputedStyle(el).pointerEvents==='none' &&
                getComputedStyle(tile).backgroundImage.includes(el.dataset.skin+'.svg') &&
                !tile.getAnimations({subtree:true}).length;
        }"""),skin
    expect(motion).not_to_be_checked()
    choose_skin('andromeda')
    assert 'andromeda.svg' in background()
    expect(scene).to_have_count(0)
    assert 'Андромеда' in page.locator('[data-name="wallpaper_motion"] .cbi-value-description').inner_text()
    motion.check()
    for skin in ('andromeda','orbit','horizon','matrix','xp','synthwave','amber','nord','catppuccin','dracula'):
        choose_skin(skin)
        playing(skin)
    page.emulate_media(reduced_motion='reduce')
    expect(scene).to_have_count(0)
    assert 'dracula.svg' in background()
    page.emulate_media(reduced_motion='no-preference')
    playing('dracula')
    motion.uncheck()
    expect(scene).to_have_count(0)
    motion.check()
    choose_skin('win98')
    expect(custom).not_to_be_checked()
    assert 'styles/win98.svg' in background()
    expect(scene).to_have_count(0)
    custom.check()
    assert 'custom-wallpaper.jpg' in page.evaluate("getComputedStyle(document.body,'::before').backgroundImage")
    choose_skin('matrix')
    playing('matrix')
    page.locator('.dm-wallpapers input[value="forest"]').check()
    choose_skin('classic')
    expect(custom).to_be_checked()
    old=custom.element_handle()
    page.get_by_role('button',name='Save',exact=True).click()
    page.wait_for_function('e => !e.isConnected',arg=old)
    assert values['widget_style']=='console' and values['chart_style']=='steps'
    expect(root).to_have_attribute('data-dm-widgets','console')
    expect(root).to_have_attribute('data-dm-charts','steps')
    assert values['wallpaper_motion']=='1' and 'custom-wallpaper.jpg' in background()
    expect(scene).to_have_count(0)
    expect(motion).to_be_checked()
    assert values['wallpaper_win98']=='custom' and values['wallpaper_matrix']=='forest' and values['wallpaper']=='custom',values
    choose_skin('matrix')
    assert 'wallpapers/forest.svg' in page.evaluate("getComputedStyle(document.body,'::before').backgroundImage")
    choose_skin('win98')
    expect(custom).to_be_checked()
    page.locator('.dm-wallpapers input[value="default"]').check()
    assert 'styles/win98.svg' in background()
    choose_skin('classic')
    expect(custom).to_be_checked()
    tab('graphics')
    remove = page.locator('.dm-own-wallpaper button')
    remove.click()
    expect(custom).to_be_disabled()
    reset()
    expect(custom).to_be_checked()
    assert "remove" not in photo_calls
    remove.click()
    previous = custom.element_handle()
    page.get_by_role("button", name="Save", exact=True).click()
    page.wait_for_function("input => !input.isConnected", arg=previous)
    page.wait_for_load_state("networkidle")
    expect(root).to_have_attribute("data-dm-custom-revision","")
    page.wait_for_load_state("networkidle")
    assert photo_calls[-1]=="remove"
    assert values['wallpaper_win98']=='default' and values['wallpaper_matrix']=='forest'
    tab('graphics')
    expect(custom).to_be_disabled()
    playing('classic')
    motion.uncheck()
    expect(scene).to_have_count(0)
    tab('appearance')
    page.get_by_role("radio", name="Светлая").check()
    tab('graphics')
    expect(page.locator('.dm-wallpapers input:checked')).to_have_value('default')
    assert page.locator('.dm-wallpapers .cbi-radio').evaluate_all(
        'xs => xs.length === 17 && xs.every(x => x.offsetHeight > 70)')
    for name in ("waves", "eclipse", "forest", "peaks", "aurora"):
        page.locator(f'.dm-wallpapers input[value="{name}"]').check()
        assert page.evaluate("document.body.dataset.dmWallpaper") == name
        assert page.evaluate("""async name => {
            const bg = getComputedStyle(document.body, '::before').backgroundImage;
            const img = new Image();
            img.src = '/luci-static/dementre/wallpapers/' + name + '.svg';
            await img.decode();
            return bg.includes(img.src);
        }""", name)
    tab('appearance')
    expect(toggle).not_to_be_checked()
    expect(slider).to_be_disabled()
    expect(slider).to_have_value("55")
    toggle.check()
    check_blocks()
    side = page.get_by_role("slider", name="Прозрачность меню")
    page.evaluate("document.body.insertAdjacentHTML('afterbegin','<aside id=dm-side></aside>')")
    def tint():
        return page.locator("#dm-side").evaluate("e => getComputedStyle(e).backgroundColor")
    before = tint()
    slider.fill("0")
    assert before == tint()
    side.fill("20")
    assert before != tint()
    opaque = panel.evaluate("e => getComputedStyle(e).backgroundColor")
    slider.fill("85")
    expect(page.locator("output").first).to_have_text("85%")
    assert opaque != panel.evaluate("e => getComputedStyle(e).backgroundColor")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.get_by_role("button", name="Reset", exact=True).click()
    expect(toggle).not_to_be_checked()
    assert not page.locator("body.dm-glass").count()
    assert page.evaluate("document.body.dataset.dmWallpaper") == "default"
    expect(mode).to_have_value("dark")
    expect(root).to_have_attribute("data-darkmode", "true")
    tab('appearance')
    page.get_by_role("radio", name="Время суток").check()
    tab('graphics')
    page.locator('.dm-wallpapers input[value="peaks"]').check()
    tab('appearance')
    toggle.check()
    effects = page.locator('.dm-appearance-block:has([data-name="snow"])')
    expect(effects.locator('h3')).to_have_text('Визуальные эффекты')
    for key in 'aurora stars rain web leaves fireflies flows'.split():
        flag = effects.locator(f'[data-name="{key}"] input[type=checkbox]')
        assert not flag.is_checked()
        flag.check()
    show_bar.uncheck()
    expect(bar).to_be_hidden()
    slider.fill("70")
    side.fill("35")
    previous = custom.element_handle()
    page.get_by_role("button", name="Save", exact=True).click()
    page.wait_for_function("input => !input.isConnected", arg=previous)
    page.wait_for_function("() => document.querySelector('input[type=range]')?.value === '70'")
    page.wait_for_load_state("networkidle")
    assert all(values[key] == '1' for key in 'aurora stars rain web leaves fireflies flows'.split())
    assert values["glass"] == "1" and values["transparency"] == "70" and values["snow"] == "1"
    assert values["wallpaper"] == "peaks" and values["mode"] == "auto"
    page.reload()
    tab('appearance')
    assert values["footer"] == "0"
    expect(show_bar).not_to_be_checked()
    expect(bar).to_be_hidden()
    show_bar.check()
    expect(bar).to_be_visible()
    expect(mode).to_have_value("auto")
    expect(root).to_have_attribute("data-dm-mode", "auto")
    expect(slider).to_have_value("70")
    expect(side).to_have_value("35")
    expect(toggle).to_be_checked()
    assert page.evaluate("document.body.dataset.dmWallpaper") == "peaks"
    # Плагин добавляет собственные карточки уже после загрузки страницы.
    page.add_style_tag(content=".zm-card, .demo-panel { background: #1c2128; }")
    page.locator("#view").evaluate("""view => {
        view.insertAdjacentHTML('beforeend', '<div class="zm-card"></div><div class="demo-panel"></div>');
    }""")
    assert page.locator(".zm-card, .demo-panel").evaluate_all(
        'xs => xs.every(x => getComputedStyle(x).backdropFilter.includes("blur"))')
    toggle.uncheck()
    expect(slider).to_be_disabled()
    assert not page.locator("body.dm-glass").count()
    assert page.evaluate("document.body.dataset.dmWallpaper") == "peaks"
    assert page.locator(".zm-card").evaluate("x => getComputedStyle(x).backdropFilter") == "none"
    # Ручная палитра должна совпадать с фактическим цветом и переживать перезагрузку.
    page.evaluate("document.body.insertAdjacentHTML('afterbegin','<aside id=dm-side></aside>')")
    page.add_style_tag(content='* {transition:none!important}')
    page.locator('#maincontent').evaluate("""e => e.insertAdjacentHTML('beforeend',
        '<button class="cbi-button cbi-button-neutral">Тест</button>')""")
    def select_mode(key, mode):
        page.locator(f'[data-name="{key}"] input[value="{mode}"]').first.evaluate("e=>e.click()")
    tab('graphics')
    for group in ('palette','control_buttons','control_toggles','control_selectors'):
        select_mode(group,'manual')
    cases = {
        'palette_accent': '#ff0000', 'palette_surface': '#0080ff', 'palette_sidebar': '#8000ff',
        'control_button': '#800000', 'control_secondary': '#00ff00',
        'control_toggleon': '#00ff00', 'control_toggleoff': '#ff0000', 'control_selector': '#ff8000'
    }
    def editor(key):
        return page.locator(f'[data-name="{key}"] .dm-hex')
    def code(key):
        return editor(key).locator('.cbi-input-text')
    for key, value in cases.items():
        field = code(key)
        default = field.input_value()
        field.fill(value.upper())
        expect(editor(key).locator('input[type=color]')).to_have_value(value)
        editor(key).locator('button').click()
        expect(field).to_have_value(default)
        field.fill(value)
    def background(selector):
        return page.locator(selector).first.evaluate('e=>getComputedStyle(e).backgroundColor')
    for theme in ('light','dark'):
        select_mode('mode', theme)
        assert background('.dm-appearance-block') == 'rgb(0, 128, 255)'
        assert background('#dm-side') == 'rgb(128, 0, 255)'
        assert background('.cbi-button-apply') == 'rgb(128, 0, 0)'
        assert background('.cbi-button-neutral') == 'rgb(0, 255, 0)'
        assert background('#cbi-dementre .cbi-checkbox input:checked') == 'rgb(0, 255, 0)'
        assert background('#cbi-dementre .cbi-checkbox input:not(:checked)') == 'rgb(255, 0, 0)'
        assert background('.cbi-tabmenu .cbi-tab') == 'rgb(255, 128, 0)'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    for color, label in [('#000000','rgb(255, 255, 255)'),('#ffffff','rgb(0, 0, 0)')]:
        editor('control_button').locator('input[type=color]').evaluate("""(e,c)=>{
            e.value=c; e.dispatchEvent(new Event('input',{bubbles:true}))
        }""",color)
        expect(code('control_button')).to_have_value(color)
        expect(page.locator('.cbi-button-apply').first).to_have_css('color',label)
    code('control_button').fill(cases['control_button'])
    tab('appearance')
    toggle.check()
    slider.fill('0')
    assert background('.dm-appearance-block') == 'rgb(0, 128, 255)'
    toggle.uncheck()
    previous = toggle.element_handle()
    page.get_by_role("button", name="Save", exact=True).click()
    page.wait_for_function("input => !input.isConnected", arg=previous)
    assert values["footer"] == "1"
    assert all(values.get(k)==v for k,v in cases.items()), values
    page.reload()
    tab('graphics')
    for key, value in cases.items():
        expect(code(key)).to_have_value(value)
    expect(page.locator('.cbi-button-apply').first).to_have_css('background-color','rgb(128, 0, 0)')
    assert not errors, errors
    # Ускоряем только часы простой страницы, чтобы проверить целые сутки без ожидания.
    clock = browser.new_page(timezone_id="Europe/Moscow")
    clock.clock.install(time="2026-03-01T05:58:00+03:00")
    clock.clock.pause_at("2026-03-01T05:59:00+03:00")
    clock.set_content('<!doctype html><html data-dm-mode="auto"><body></body></html>')
    clock.add_style_tag(path=htdocs / "luci-static/dementre/cascade.css")
    clock.add_script_tag(path=htdocs / "luci-static/dementre/daylight.js")

    def palette(minutes):
        if minutes:
            clock.clock.fast_forward(minutes * 60000)
        return clock.evaluate("""() => [document.documentElement.dataset.darkmode,
            getComputedStyle(document.body).backgroundColor]""")

    # Автоматический режим остаётся включённым при смене стиля.
    def check_modes(dark):
        assert clock.evaluate("""dark => {
            const root = document.documentElement;
            for (const [id,style] of Object.entries(window.dmStyles)) {
                document.dispatchEvent(new CustomEvent('dm-skin',{detail:id}));
                if (root.dataset.darkmode !== String(dark) || root.dataset.dmMode !== 'auto') return false;
                if (id !== 'classic' && getComputedStyle(root).getPropertyValue('--dm-palette-panel').trim() !== style.panel) return false;
            }
            document.dispatchEvent(new CustomEvent('dm-skin',{detail:'classic'}));
            return true;
        }""",dark)

    check_modes(True)
    night = palette(0)
    morning = palette(61)
    late_morning = palette(60)
    noon = palette(60)
    assert night[0] == morning[0] == 'true' and late_morning[0] == noon[0] == 'false'
    assert len({night[1], morning[1], late_morning[1], noon[1]}) == 4
    check_modes(False)
    assert palette(540) == noon
    assert palette(60) == late_morning
    assert palette(60) == morning
    assert palette(60) == night
    assert palette(180) == night
    check_modes(True)
    # Меню на ПК использует акцент стиля и оставляет место для захвата мышью.
    assert clock.evaluate("""() => {
        const side=document.createElement('aside');
        side.id='dm-side';
        document.body.append(side);
        const colors=new Set();
        for (const skin of Object.keys(window.dmStyles)) {
            document.dispatchEvent(new CustomEvent('dm-skin',{detail:skin}));
            const thumb=getComputedStyle(side,'::-webkit-scrollbar-thumb');
            if (thumb.borderWidth!=='3px' || getComputedStyle(side,'::-webkit-scrollbar').width!=='12px') return false;
            colors.add(thumb.backgroundColor);
        }
        return colors.size>1;
    }""")
    browser.close()
print("Режимы темы, смена времени суток, фоны, карточки плагинов, предпросмотр, крайние значения, сброс и сохранение прозрачности проверены")
