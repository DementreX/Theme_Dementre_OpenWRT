"""Проверка оформления плагинов в LuCI без доступа к роутеру."""
from argparse import ArgumentParser
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

parser = ArgumentParser()
parser.add_argument("www", type=Path, help="каталог www из OpenWrt")
parser.add_argument("--zapret-css", type=Path, help="дополнительно загрузить style.css Zapret Manager")
args = parser.parse_args()
bootstrap = args.www / "luci-static/bootstrap"
theme = Path(__file__).resolve().parents[1] / "htdocs/luci-static/dementre"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"))
    page = browser.new_page()
    page.set_content("""<!doctype html><html lang="ru" data-darkmode="true" class="zm-theme-dark">
    <meta charset="utf-8"><body class="dm-admin" data-page="admin-services-zapret-manager">
    <div id="maincontent" class="container"><div id="view"></div></div></body></html>""")
    page.add_style_tag(path=bootstrap / "cascade.css")
    page.add_style_tag(content="@media(max-width:854px){" + (bootstrap / "mobile.css").read_text() + "}")
    page.add_style_tag(path=theme / "cascade.css")
    # Плагин добавляет свои стили и содержимое уже после загрузки темы.
    if args.zapret_css:
        page.add_style_tag(path=args.zapret_css)
    page.add_style_tag(content="""
        .demo-panel, html.zm-theme-dark .zm-card, .panel-body { background: #1c2128; color: white; }
        .zm-seg-item.zm-active, .zm-switch-on { background: green; }
        .card.warning, .tile.selected, .zm-tile.zm-tile-off, [data-dm-glass="off"] { background: #872328; }
        .zm-wrap { display: flex; flex-direction: column; gap: 16px; }
        .zm-seg { display: flex; flex-wrap: wrap; gap: 8px; }
        * { transition: none !important; }
    """)
    page.locator("#view").evaluate("""view => { view.innerHTML = `
      <div class="zm-wrap">
        <div class="zm-header"><h2>Zapret Manager</h2></div>
        <div class="zm-tabsplit zm-tabs-one" data-dm-tabs><div class="zm-actions zm-tabgrp">
          <button class="cbi-button cbi-button-positive">Настройки</button>
          <button class="cbi-button cbi-button-neutral">Сервисы</button>
          <button class="cbi-button cbi-button-neutral">Устройства</button>
          <button class="cbi-button cbi-button-neutral">Исключения</button>
        </div></div>
        <div class="zm-card zm-kv"><h3>Компоненты</h3>
          <div class="zm-row"><span class="zm-label">Zapret</span><span class="zm-badge zm-ok"><i class="zm-dot"></i>запущен</span></div>
          <div class="zm-row"><span class="zm-label">Steer</span><span class="zm-badge zm-ok"><i class="zm-dot"></i>работает</span></div>
        </div>
        <div class="zm-card"><h3>Настройки Steer</h3>
          <div class="zm-row"><span class="zm-label">DNS сервисов</span>
            <div class="zm-seg"><div class="zm-seg-item zm-active">Через туннель</div>
            <div class="zm-seg-item">Через роутер</div></div></div>
          <div class="zm-hint">Как обрабатывать DNS-запросы выбранных сервисов.</div>
          <div class="zm-row"><span class="zm-label">Автозапуск</span><div class="zm-switch zm-switch-on"><span></span></div></div>
        </div>
      </div>
      <div class="cbi-map">
        <ul class="cbi-tabmenu" data-dm-tabs><li class="cbi-tab"><a>Основные</a></li><li class="cbi-tab-disabled"><a>Журнал</a></li></ul>
        <div class="cbi-section"><h3>Настройки службы</h3>
          <div class="cbi-value"><label class="cbi-value-title" for="enable">Включить</label>
          <div class="cbi-value-field"><div class="cbi-checkbox"><input type="hidden"><input type="checkbox" id="enable"></div></div></div>
          <div class="cbi-value"><label class="cbi-value-title" for="name">Имя</label>
          <div class="cbi-value-field"><input type="text" id="name" value="OpenWrt"></div></div>
        </div>
      </div>
      <div class="demo-panel"><div class="panel-body">Панель плагина</div></div>
      <div class="card warning"></div><div class="tile selected"></div>
      <div class="zm-tile zm-tile-off"></div><div class="card" data-dm-glass="off"></div>
      <div class="cbi-progressbar"><div style="background: #ffa820"></div></div>`; }""")

    def style(selector, prop="backgroundColor"):
        return page.locator(selector).first.evaluate("(el, prop) => getComputedStyle(el)[prop]", prop)

    for width in (320, 390, 1280):
        page.set_viewport_size({"width": width, "height": 900})
        for mode, dark in (("dark", True), ("light", False), ("auto", False), ("auto", True)):
            for glass in (False, True):
                page.evaluate("""([mode, dark, glass]) => {
                    const root = document.documentElement;
                    root.dataset.dmMode = mode;
                    root.dataset.darkmode = dark;
                    root.style.setProperty('--dm-twilight', mode === 'auto' ? '35%' : '0%');
                    document.body.classList.toggle('dm-glass', glass);
                }""", [mode, dark, glass])
                # Снимаем все значения за один проход, пока палитра не изменилась.
                failures = page.evaluate("""glass => {
                    const css = selector => getComputedStyle(document.querySelector(selector));
                    const bg = selector => css(selector).backgroundColor;
                    const errors = [];
                    if (document.documentElement.scrollWidth > innerWidth) errors.push('Ширина');
                    for (const selector of ['.zm-card', '.demo-panel']) {
                        if (bg(selector) !== bg('.cbi-section') || css(selector).borderRadius !== '13px'
                            || css(selector).backdropFilter.includes('blur') !== glass) errors.push(selector);
                    }
                    for (const selector of ['.card.warning', '.tile.selected', '.zm-tile-off', '[data-dm-glass="off"]']) {
                        if (bg(selector) !== 'rgb(135, 35, 40)') errors.push(selector);
                    }
                    if (bg('.cbi-progressbar > div') !== 'rgb(255, 168, 32)') errors.push('Шкала');
                    if (bg('.zm-active') !== bg('.cbi-tab') || bg('.cbi-tab') !== bg('.zm-tabgrp .cbi-button-positive')
                        || css('.zm-active').color !== css('.cbi-tab a').color) errors.push('Вкладки');
                    if (css('.zm-hint').color !== css('.cbi-tab-disabled a').color) errors.push('Подсказки');
                    if (css('#enable').width !== '42px' || css('input[type="hidden"]').display !== 'none')
                        errors.push('Переключатели');
                    return errors;
                }""", glass)
                assert not failures, (width, mode, dark, glass, failures)
        page.locator("#enable").check()
        assert style("#enable") == style(".zm-switch-on")
        page.locator("#enable").uncheck()
        page.locator("#name").focus()
        assert style("#name", "outlineColor") == style(".zm-switch-on")
    browser.close()
    print("Оформление карточек, вкладок, полей, переключателей и сигнальных цветов проверено")
