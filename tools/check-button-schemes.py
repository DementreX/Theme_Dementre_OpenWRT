"""Browser regression: original button colors independent of the page palette."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

css=Path(sys.argv[1]).resolve()
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={"width":390,"height":844})
    page.set_content("""<!doctype html><html data-darkmode="true" data-dm-mode="dark" data-dm-wallpaper="sakura" data-dm-controlbuttons="standard"><body class="dm-admin"><div id="maincontent"><button id="primary" class="btn cbi-button-apply">Сохранить</button><button id="secondary" class="btn cbi-button-neutral">Отмена</button></div></body></html>""")
    page.add_style_tag(path=css)
    page.add_script_tag(path=css.parent/"daylight.js")
    button=page.locator("#primary")
    bg=lambda:button.evaluate("e=>getComputedStyle(e).backgroundColor")
    text=lambda:button.evaluate("e=>getComputedStyle(e).color")
    def change(detail):
        page.evaluate("d=>document.dispatchEvent(new CustomEvent('dm-appearance',{detail:d}))",detail)
    def mode(value):
        page.evaluate("d=>document.dispatchEvent(new CustomEvent('dm-mode',{detail:d}))",value)
    assert bg()=="rgb(64, 227, 187)",bg()
    assert text()=="rgb(11, 41, 36)",text()
    change({"wallpaper":"ocean","palette":"manual","accent":"#ff0000"})
    assert bg()=="rgb(64, 227, 187)",bg()
    mode("light")
    assert bg()=="rgb(0, 109, 92)",bg()
    assert text()=="rgb(255, 255, 255)",text()
    mode("dark")
    change({"controlbuttons":"auto","wallpaper":"sakura"})
    sakura=bg()
    change({"wallpaper":"ocean"})
    ocean=bg()
    assert sakura!=ocean,(sakura,ocean)
    change({"accent":"#ffff00"})
    assert bg()==ocean,bg()
    change({"controlbuttons":"manual","controlbutton":"#ff6600"})
    manual=bg()
    change({"wallpaper":"forest"})
    assert bg()==manual,bg()
    change({"controlbuttons":"standard"})
    assert bg()=="rgb(64, 227, 187)",bg()
    change({"controlbuttons":"auto","wallpaper":"default"})
    assert bg()=="rgb(64, 227, 187)",bg()
    browser.close()
print("Three button schemes: browser checks passed")
