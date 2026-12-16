"""Browser regression against original light/dark CSS tokens; no live router required."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

css=Path(sys.argv[1]).resolve()
expected={
    "dark":{"--dm-page":"#0c1320","--dm-sidebar":"#101927","--dm-header":"#0f1826","--panel":"#131e2f","--accent":"#40e3bb","--dm-button-text":"#0b2924","--dm-switch-off":"#465873","--dm-selected":"#153334","--dm-row":"#162235","--line":"#253144","--ink":"#edf3fd","--dm-text":"#d3dded","--muted":"#9cacc1"},
    "light":{"--dm-page":"#eff4f9","--dm-sidebar":"#fff","--dm-header":"#f9fcff","--panel":"#fff","--accent":"#006d5c","--dm-button-text":"#fff","--dm-switch-off":"#879aae","--dm-selected":"#d5f5ee","--dm-row":"#f1f6fa","--line":"#d5e0eb","--ink":"#10233c","--dm-text":"#293e56","--muted":"#465e76"}
}
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={"width":390,"height":844})
    page.set_content("""<!doctype html><html data-darkmode="true" data-dm-mode="dark" data-dm-wallpaper="sakura" data-dm-palette="standard" data-dm-controlbuttons="auto"><body class="dm-admin"><div id="maincontent"><button id="primary" class="btn cbi-button-apply">Сохранить</button><div class="cbi-value"><div class="cbi-value-field"><label class="cbi-checkbox"><input type="checkbox" checked></label></div></div></div></body></html>""")
    page.add_style_tag(path=css)
    page.add_script_tag(path=css.parent/"daylight.js")
    def change(detail):
        page.evaluate("d=>document.dispatchEvent(new CustomEvent('dm-appearance',{detail:d}))",detail)
    def mode(value):
        page.evaluate("d=>document.dispatchEvent(new CustomEvent('dm-mode',{detail:d}))",value)
    def attr(name):
        return page.locator("html").get_attribute(name)
    def tokens(keys):
        return page.evaluate("keys=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(document.documentElement).getPropertyValue(k).trim().toLowerCase()]))",list(keys))
    def original(theme):
        mode(theme)
        assert attr("data-dm-palette-active")=="0"
        assert tokens(expected[theme])==expected[theme],tokens(expected[theme])
    for theme in ("dark","light"):
        for wallpaper in ("sakura","ocean","forest","default","custom"):
            change({"palette":"standard","wallpaper":wallpaper,"customColor":"#ee7711","customRevision":"a"*64})
            original(theme)
            assert page.locator("body").get_attribute("data-dm-wallpaper")==wallpaper
            assert attr("data-dm-buttons-standard")=="1"
    page.evaluate("""() => document.body.insertAdjacentHTML('beforeend',
        '<div id="dm-panel"><div class="dm-legend"><span></span><span></span></div>' +
        ['rx-card','tx-card','load-card','temp','ram-card'].map(n =>
        '<article class="dm-metric dm-'+n+'"><canvas></canvas></article>').join('') + '</div>')""")
    def tones():
        colors = page.locator('#dm-panel span, #dm-panel canvas').evaluate_all("""els =>
            els.map(e=>getComputedStyle(e).getPropertyValue('--tone').trim())""")
        assert colors[:2] == colors[2:4] and len(set(colors[2:])) == 5
        return colors
    for theme in ("dark","light"):
        mode(theme)
        change({"palette":"auto","wallpaper":"ocean"})
        before = tones()
        change({"palette":"auto","wallpaper":"sakura"})
        assert all(x != y for x,y in zip(before,tones()))
    assert attr("data-dm-palette-active")=="1"
    assert tokens(expected["light"])!=expected["light"]
    change({"palette":"manual","accent":"#ff0000","surface":"#aa6644","sidebar":"#4444ff"})
    assert attr("data-dm-palette-active")=="1"
    change({"palette":"standard","controlbuttons":"manual","controlbutton":"#ee6600","controltoggles":"manual","controltoggleon":"#339933","controlselectors":"manual","controlselector":"#4444ff"})
    original("dark")
    for group in ("buttons","toggles","selectors"):
        assert attr("data-dm-control-"+group+"-active")=="1"
    button=page.locator("#primary")
    chosen=button.evaluate("e=>getComputedStyle(e).backgroundColor")
    change({"wallpaper":"ocean"})
    assert button.evaluate("e=>getComputedStyle(e).backgroundColor")==chosen
    change({"controlbuttons":"auto","controltoggles":"auto","controlselectors":"auto"})
    original("dark")
    assert button.evaluate("e=>getComputedStyle(e).backgroundColor")=="rgb(64, 227, 187)"
    browser.close()
print("Global classic palette: original light/dark tokens, wallpapers and manual overrides passed")
