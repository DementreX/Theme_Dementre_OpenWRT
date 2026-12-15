"""Проверка ширины страниц в Chromium со стилями Bootstrap из OpenWrt 25.12."""
import argparse
import shutil
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
IP = "fe80:3207:5c58:b6dd:3969:ae10:ff20:7890/64"
NAME = "netis-" + "abcdefgh" * 7
VALUE = "33.34 MiB / 234.63 MiB (14%)"


def actions(*labels):
    return '<td class="td cbi-section-table-cell nowrap cbi-section-actions" style="min-width:326px;width:326px"><div>' + " ".join(
        f'<button class="btn cbi-button">{label}</button>' for label in labels
    ) + "</div></td>"


def panel(title, body):
    return f'<div class="cbi-section"><h3>{title}</h3><div>{body}</div></div>'


def progress(label, value):
    return f"""<tr class="tr"><td class="td left" width="33%">{label}</td>
    <td class="td left"><div class="cbi-progressbar" title="{value}">
    <div style="width:{value.split("(")[1].rstrip(")")}"></div></div></td></tr>"""


def tabs(*labels):
    return '<ul class="cbi-tabmenu">' + "".join(
        f'<li><a href="#">{title}</a></li>' for title in labels
    ) + "</ul>"


ports = "".join(f"""
<div class="ifacebox" style="margin:.25em;min-width:70px;max-width:100px">
<div class="ifacebox-head"><strong>{name}</strong></div>
<div class="ifacebox-body"><span>▣</span><br>{status}</div>
<div class="ifacebox-head" style="display:flex"><div class="zonebadge" style="flex:1;height:3px"></div></div>
<div class="ifacebox-body"><div style="text-align:left;font-size:80%">▲ 1023.5 MiB<br>▼ 765.4 MiB</div></div>
</div>""" for name, status in zip(("eth1", "lan1", "lan2", "lan3"),
                                ("1 GbE", "нет соединения", "1 GbE", "нет соединения")))

overview = panel("Память", '<table class="table">' + progress("Свободно", VALUE) +
                 progress("Свободно в подкачке", "141.00 MiB / 163.00 MiB (86%)") + "</table>")
overview += panel("Хранилище", '<table class="table">' +
                  progress("Дисковое пространство", "35.15 MiB / 93.52 MiB (37%)") +
                  progress("Временное хранилище", "20.13 MiB / 117.32 MiB (17%)") + "</table>")
overview += panel("Состояние портов", '<div style="display:grid;grid-template-columns:'
                  'repeat(auto-fit, minmax(70px, 1fr));margin-bottom:1em">' + ports + "</div>")
overview += panel("Сеть", f"""<div class="network-status-table"><div class="ifacebox">
    <div class="ifacebox-head">IPv6</div><div class="ifacebox-body"><span>
    <span class="nowrap"><strong>Адрес:</strong> {IP}</span></span></div></div></div>""")

interfaces = tabs("Интерфейсы", "Устройства", "Основные настройки интерфейсов")
interfaces += panel("Интерфейсы", f"""<table id="cbi-network-interface" class="table cbi-section-table">
<tr class="tr cbi-section-table-row">
<td class="td cbi-value-field" data-widget="CBI.DummyValue" data-name="_ifacebox">
<div class="ifacebox"><div class="ifacebox-head"><strong>ETHERNET_6</strong></div>
<div class="ifacebox-body">▣ ▣<br><small>pppoe-ETHERNET</small></div></div></td>
<td class="td cbi-value-field" data-widget="CBI.DummyValue" data-name="_ifacestat"><div>
<span class="nowrap"><strong>Протокол:</strong> Виртуальный динамический интерфейс</span><br>
<span class="nowrap"><strong>RX (приём):</strong> 101.69 MB (150611 пакетов)</span><br>
<span class="nowrap"><strong>IPv6:</strong> {IP}</span></div></td>
{actions('Перезапустить', 'Остановить', 'Изменить', 'Удалить')}</tr></table>""")

processes = """<h2>Процессы</h2><table class="table"><tr class="tr table-titles">
<th class="th">PID</th><th class="th">Владелец</th><th class="th">Команда</th>
<th class="th">Использование процессора (%)</th><th class="th">Использование памяти (%)</th>
<th class="th cbi-section-actions"></th></tr><tr class="tr">""" + "".join(
    f'<td class="td" data-title="{k}">{v}</td>' for k, v in [
        ("PID", "1"), ("Владелец", "root"), ("Команда", "/usr/sbin/" + NAME),
        ("Использование процессора (%)", "0%"), ("Использование памяти (%)", "1%")]
) + actions("Перезапустить", "Завершить", "Принудительно завершить") + "</tr></table>"

form = panel("Администрирование", f"""
<div class="cbi-value"><label class="cbi-value-title">Имя устройства</label>
<div class="cbi-value-field"><div class="control-group"><input type="text" value="{NAME}">
<button class="btn">Синхронизировать с браузером</button></div></div></div>
<div class="cbi-section-create"><input type="text"><button class="btn">Добавить интерфейс</button></div>
<pre>{NAME}</pre>""") + """
<div class="cbi-page-actions"><button class="btn cbi-button-apply">Сохранить и применить</button>
<button class="btn">Сохранить</button><button class="btn">Сбросить</button></div>"""

pages = {"status-overview": overview, "network-network": interfaces, "status-processes": processes,
         "system-admin": form, "network-wireless": '<div class="modal cbi-modal">' + form + "</div>"}

startup = '<ul class="cbi-tabmenu" data-dm-tabs><li class="cbi-tab"><a>Скрипты инициализации</a></li><li><a>Пользовательские скрипты</a></li></ul>'
startup += '<div data-tab="init"><table class="table">' + ''.join(
    '<tr class="tr"><td class="td" data-title="Приоритет">00</td><td class="td" data-title="Скрипт инициализации">' + name + '</td>' +
    actions('Включено', 'Запустить', 'Перезапустить', 'Перезагрузить', 'Остановить') + '</tr>'
    for name in ['sysfixtime', 'urngd', 'boot']) + '</table></div>'
packages = """<div class="controls"><div><span class="control-group">
<input type="text"><button class="btn">OK</button></span></div>
<div><span class="control-group"><button class="btn">Обновить списки…</button>
<button class="btn">Загрузить пакет…</button><button class="btn">Настроить opkg</button></span></div>
</div><table class="table" id="packages">""" + ''.join(
    '<tr class="tr"><td class="td" data-title="Имя пакета">' + name +
    '</td><td class="td version" data-title="Версия">' + NAME +
    '</td><td class="td size" data-title="Размер">5.12 KiB</td>' +
    actions('Установить…') + '</tr>' for name in ['464xlat', '6in4']) + '</table>'
pages.update({'system-startup': startup, 'system-package-manager': packages})

routes = tabs("Статические маршруты IPv4", "Статические маршруты IPv6", "Правила IPv4", "Правила IPv6")
pages["network-routes"] = ('<div class="cbi-map"><div class="cbi-map-descr">Описание маршрутизации</div>' +
                           routes.replace('<ul ', '<ul data-dm-tabs ') + '</div>')
pages["system-crontab"] = ('<p class="cbi-section-descr">Планировщик</p><p><textarea style="width:100%">'
                           + NAME * 3 + '</textarea></p><div class="cbi-page-actions">'
                           '<button class="cbi-button cbi-button-save">Сохранить</button></div>')
pages["services-ddns"] = '<div id="cbi-ddns">' + panel("Динамический DNS", """
<div class="cbi-value" data-name="_refresh_services" data-widget="CBI.ButtonValue">
<label class="cbi-value-title">&nbsp;</label><div class="cbi-value-field"><output>
<button class="cbi-button">Обновить список служб DDNS</button></output></div></div>""") + '</div>'
pages["system-flash"] = '<div id="cbi-json">' + panel("Действия", '<div data-widget="CBI.ContainerValue">' +
                         panel("Резервная копия", '<div class="cbi-value-field"><output>'
                               '<button class="cbi-button">Создать архив</button></output></div>') + '</div>') + '</div>'

pages.update({
    "system-reboot": '<h2>Перезагрузка</h2><p>Нажмите кнопку для перезагрузки устройства.</p><hr>',
    "status-nftables": '<h3>Таблица правил IPv4/IPv6</h3><h4>Цепочка фильтрации</h4><dl><dd>Политика обработки пакетов</dd></dl>',
    "status-logs-syslog": '<h2>Системный журнал</h2><label>Не содержит <input type="text"></label>',
    "status-channel_analysis": '<h2>Анализ каналов</h2><div>Сканирование беспроводных сетей…</div>',
    "services-example": '<div><section>Текст сторонней службы без классов LuCI</section></div>',
})

# Проверяем также внутреннее переполнение скрытых краями ячеек и положение кнопок.
measure = """() => {
    const issues = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) issues.push('страница ' + root.scrollWidth);
    for (const el of document.querySelectorAll('body *')) {
        if (!el.clientWidth || el.matches('input,textarea,select')) continue;
        const r = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth + 2 || r.right > innerWidth + 1 || r.left < -1)
            issues.push((el.className || el.tagName) + ' ' + el.scrollWidth + '/' + el.clientWidth);
        if (el.matches('#view button')) {
            const parent = el.closest('.td,.cbi-section,.cbi-page-actions,.controls').getBoundingClientRect();
            if (r.left < parent.left - 1 || r.right > parent.right + 1) issues.push(el.innerText);
        }
    }
    return issues;
}"""


def check_steer(page, styles, width):
    # Steer 5.115 пересоздаёт группы после каждого переключения вкладки.
    menu = (ROOT / "htdocs/luci-static/resources/menu-dementre.js").read_text()
    page.set_content(f"""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>{styles}
        .zm-wrap {{ display: flex; flex-direction: column; }}
        .zm-tabsplit, .zm-actions {{ display: flex; flex-wrap: wrap; }}
        .zm-tabs-one > .zm-tabgrp {{ width: 100%; max-width: 100%; flex: 1 1 100%; }}
        .zm-tabs-one > .zm-tabgrp > .cbi-button {{ flex: 1 1 0; }}
        </style><body class="dm-admin"><div class="container" id="maincontent">
        <div id="view"><div class="zm-wrap"><div class="zm-tabsplit"></div></div></div></div>""")
    page.evaluate("() => {\n" + menu.split("return baseclass.extend")[0] + "\nwatchTabs('admin/services/zapret-manager/steer'.split('/')); }")
    page.evaluate("""() => {
        const bar = document.querySelector('.zm-tabsplit');
        const labels = ['Подключение', 'Сервисы', 'Устройства', 'Исключения', 'Настройки'];
        window.renderTabs = (index, split) => {
            bar.classList.toggle('zm-tabs-one', !split);
            bar.replaceChildren();
            for (const [i, label] of labels.entries()) {
                if (!i || (split && i === 3)) {
                    const group = document.createElement('div');
                    group.className = 'zm-actions zmw-tabs zm-tabgrp';
                    bar.append(group);
                }
                const button = document.createElement('button');
                button.className = 'cbi-button' + (i === index ? ' cbi-button-positive' : '');
                button.textContent = label;
                bar.lastChild.append(button);
            }
        };
        renderTabs(4, false);
    }""")
    bar = page.locator(".zm-tabsplit")
    for split in (False, True):
        for index in (4, 0, 2, 3):
            page.evaluate("args => renderTabs(...args)", [index, split])
            assert bar.evaluate("""bar => {
                const row = bar.getBoundingClientRect();
                const tab = bar.querySelector('.cbi-button-positive').getBoundingClientRect();
                return document.documentElement.scrollWidth <= innerWidth + 1 &&
                    tab.left >= row.left - 1 && tab.right <= row.right + 1 &&
                    [...bar.querySelectorAll('button')].every(b =>
                        b.getBoundingClientRect().top === tab.top && b.clientWidth >= b.scrollWidth - 1 &&
                        getComputedStyle(b).whiteSpace === 'nowrap');
            }"""), (width, split, index)
        if width <= 430:
            assert bar.evaluate("b => b.scrollWidth > b.clientWidth && getComputedStyle(b).overflowX === 'auto'")


def check_tabs(page, styles, width):
    menu = (ROOT / "htdocs/luci-static/resources/menu-dementre.js").read_text()
    page.set_content(f"""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>{styles}
        .zm-wrap {{ display: flex; flex-direction: column; }}
        .zm-actions, .zm-seg {{ display: flex; flex-wrap: wrap; gap: 8px; }}
        .zm-s2-nav {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }}
        .zm-seg-item {{ overflow: hidden; text-overflow: ellipsis; }}
        </style><body class="dm-admin"><div class="container" id="maincontent">
        <div id="view"><div class="zm-wrap"><div></div></div></div></div>""")
    page.evaluate("() => {\n" + menu.split("return baseclass.extend")[0] +
                  "\nwatchTabs('admin/services/zapret-manager/strategy'.split('/')); }")
    # Панели создаются после загрузки страницы. У обычных действий тот же класс zm-actions.
    page.evaluate("""() => {
        const labels = ['Стратегии', 'Тест стратегий', 'Редактор списков', 'Исключение устройств'];
        const items = (tag, cls) => labels.map(t => '<' + tag + ' class="' + cls + '">' +
            (tag === 'li' ? '<a href="#">' + t + '</a>' : t) + '</' + tag + '>').join('');
        const buttons = items('button', 'cbi-button').replace('cbi-button', 'cbi-button cbi-button-positive');
        document.querySelector('.zm-wrap > div').innerHTML =
            '<div class="zm-actions">' + buttons + '</div>' +
            '<div class="zm-card"><div class="zm-actions">' + buttons + '</div></div>' +
            '<div class="zm-seg zm-s2-nav">' + items('div', 'zm-seg-item') + '</div>' +
            '<ul class="tabs">' + items('li', '') + '</ul>';
        document.body.insertAdjacentHTML('beforeend', '<div class="modal" style="display:block;width:90%">' +
            '<ul class="cbi-tabmenu">' + items('li', 'cbi-tab-disabled') + '</ul></div>');
    }""")
    assert page.locator('[data-dm-tabs]').count() == 4
    assert not page.locator('.zm-card [data-dm-tabs]').count()
    for pos in (-1, 0):
        page.evaluate("""pos => {
            for (const bar of document.querySelectorAll('[data-dm-tabs]')) {
                const cls = bar.matches('.tabs') ? 'active' : bar.matches('.cbi-tabmenu') ? 'cbi-tab' :
                    bar.matches('.zm-actions') ? 'cbi-button-positive' : 'zm-active';
                for (const el of bar.children) el.classList.remove(cls);
                [...bar.children].at(pos).classList.add(cls);
            }
        }""", pos)
        result = page.evaluate("""pos => [...document.querySelectorAll('[data-dm-tabs]')].map(bar => {
            const row = bar.getBoundingClientRect();
            const tab = [...bar.children].at(pos).getBoundingClientRect();
            return row.width > 0 && tab.left >= row.left - 1 && tab.right <= row.right + 1 &&
                [...bar.children].every(el => el.getBoundingClientRect().top === tab.top &&
                    el.scrollWidth <= el.clientWidth + 1);
        })""", pos)
        assert all(result), (width, pos, result)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1 && scrollY === 0')


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("www", type=Path, help="каталог www из файловой системы OpenWrt")
    parser.add_argument("--screenshots", type=Path, help="каталог для снимков экрана")
    args = parser.parse_args()
    base = args.www / "luci-static/bootstrap"
    theme = ROOT / "htdocs/luci-static/dementre/cascade.css"
    styles = (base / "cascade.css").read_text() + "\n@media (max-width:854px) {\n" + (
        base / "mobile.css").read_text() + "\n}\n" + theme.read_text()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    failures = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        for width in (320, 360, 375, 390, 430, 600, 601, 700, 701, 768, 854, 1024, 1366):
            page = browser.new_page(viewport={"width": width, "height": 844}, is_mobile=width <= 600)
            for name, content in pages.items():
                page.set_content(f"""<!doctype html><html lang="ru" data-darkmode="true">
                <meta name="viewport" content="width=device-width, initial-scale=1"><style>{styles}</style>
                <body class="dm-admin" data-page="admin-{name}">
                <header><button id="dm-toggle">☰</button><div id="indicators">
                <span data-indicator="poll" data-style="active">Обновляется</span></div>
                <span id="dm-host">OpenWrt</span></header>
                <div class="container" id="maincontent"><div id="view">{content}</div></div>
                </body></html>""")
                if name in ('system-startup', 'status-processes', 'system-package-manager'):
                    assert page.locator('#view .table').first.evaluate("e => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)'")
                    if width <= 700:
                        assert page.locator('.tr:has(.td)').evaluate_all('''rows => rows.length && rows.every(row =>
                            getComputedStyle(row).backgroundColor !== 'rgba(0, 0, 0, 0)')''')
                if name == 'network-routes' and width <= 1100:
                    assert page.locator('.cbi-tabmenu').evaluate("e => e.scrollWidth <= e.clientWidth + 1")
                if name == 'services-ddns' and width <= 700:
                    assert not page.locator('.cbi-value-title').is_visible()
                if name == 'system-flash':
                    assert page.locator('[data-widget] > .cbi-section').evaluate("e => getComputedStyle(e).borderTopWidth === '0px'")
                if name == 'system-crontab':
                    assert page.locator('textarea').evaluate("e => e.scrollWidth > e.clientWidth && e.value.length > 100")
                assert page.locator('#maincontent, #view').evaluate_all("""els => els.every(e =>
                    getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)')"""), (width, name)
                if name in ('system-reboot', 'status-nftables', 'status-logs-syslog',
                            'status-channel_analysis', 'services-example'):
                    assert page.locator('#view h2,#view h3,#view h4,#view p,#view dl,#view label,#view section,#view > div:not(:has(*))').evaluate_all(
                        """els => els.length && els.every(e => getComputedStyle(e).backgroundColor.startsWith('rgb('))"""), (width, name)
                issues = page.evaluate(measure)
                if issues:
                    failures += 1
                    print(width, name, ", ".join(issues[:6]))
                if args.screenshots and width == 390:
                    page.screenshot(path=args.screenshots / f"{name}.png", full_page=True)
            check_steer(page, styles, width)
            check_tabs(page, styles, width)
            page.close()
        browser.close()
    if failures:
        raise SystemExit(f"Обнаружено переполнение в {failures} проверках")
    print("Проверки ширины страниц пройдены")


if __name__ == "__main__":
    run()
