"""Штатный маршрут LuCI, счётчики процессов и диалог установки. Все RPC локальные."""
import json
import subprocess
import sys
from pathlib import Path
from shutil import which
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright, expect

root = Path(sys.argv[1]).resolve()
htdocs = Path('htdocs')
templates = root/'usr/share/ucode/luci/template'
ucode = [root/'lib/ld-musl-x86_64.so.1', '--library-path', f'{root}/lib:{root}/usr/lib',
         root/'usr/bin/ucode']
header = Path('ucode/template/themes/dementre/header.ut').read_text()
menu = json.loads((root/'usr/share/luci/menu.d/luci-mod-status.json').read_text())
route = 'admin/status/processes'
# В LuCI view.ut включает header.ut, затем шаблон темы в дочерней области видимости.
scope = header[header.index('const signedIn'):header.index('// На странице входа')]
program = """
const ctx={ authsession:'test' }, access=() => true, dispatched=model.dispatched;
const outer = proto({ view: dispatched.action.path }, global);
const inner = proto({ctx, access, dispatched},proto({},outer));
call(loadstring(model.code),null,inner);
print(outer.view);
"""
def get_view(node):
    return subprocess.check_output([*ucode, '-D', 'model='+json.dumps(dict(code=scope,dispatched=node)), '-e',program],text=True)

view = get_view(menu[route])
assert view == 'dementre-processes' and get_view(dict(action=dict(path='status/overview'))) == 'status/overview'
html = """<!doctype html><html lang="ru" data-darkmode="true" data-dm-skin="classic">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/luci-static/bootstrap/cascade.css">
<link rel="stylesheet" href="/luci-static/bootstrap/mobile.css" media="(max-width:854px)">
<link rel="stylesheet" href="/luci-static/dementre/cascade.css">
<link id="dm-components" rel="stylesheet" href="/luci-static/dementre/components.css">
<link rel="stylesheet" href="/luci-static/dementre/widgets.css">
<link rel="stylesheet" href="/luci-static/dementre/processes.css">
<script src="/luci-static/dementre/daylight.js"></script>
<script defer src="/luci-static/dementre/components.js"></script>
<script>window.TR = {};</script>
<script src="/luci-static/resources/cbi.js"></script>
<body class="dm-admin" data-page="admin-status-processes">
<div id="maincontent" class="container">
<script src="/luci-static/resources/luci.js"></script>
<script>
const path = ['admin','status','processes'];
L = new LuCI({scriptname:'/cgi-bin/luci',media:'/luci-static/dementre',
    resource:'/luci-static/resources',requestpath:path,dispatchpath:path,pollinterval:5,
    ubuspath:'/ubus/',sessionid:'test',nodespec:{satisfied:true,readonly:false}});
</script>
<div id="view"><script>L.require('ui').then(ui => ui.instantiateView('VIEW'));</script></div>
</div></body></html>""".replace('VIEW',view)
tick = 0
start = 30
calls = []
items = [(1,'root','/sbin/procd',0,1200), (12,'root','/usr/sbin/uhttpd -f -p 80',15,1600),
         (23,'dnsmasq','/usr/sbin/dnsmasq -C /var/etc/dnsmasq.conf',5,16400),
         (55,'root','[kworker/0:1]',1,0), (61,'network','/sbin/netifd',3,720),
         (71,'root','/sbin/rpcd',4,1880), (92,'root','/usr/sbin/hostapd',2,5300),
         (120,'root','/usr/sbin/very-long-name --note <i>data</i>',0,12160)]

def rpc(q):
    params=q.get('params',[])
    result={}
    if len(params)>=4:
        method=params[2]
        if method=='getProcessList':
            result={'result':[{'PID':str(pid),'USER':owner,'COMMAND':cmd,'STAT':'R' if cpu>4 else 'S',
                     '%CPU':f'{cpu}%','%MEM':'4%'} for pid,owner,cmd,cpu,_ in items]}
        if method=='info':
            result={'memory':{'total':268435456,'free':67108864}}
        if method=='exec':
            calls.append(params[3])
            result={'code':0}
    return {'jsonrpc':'2.0','id':q['id'],'result':[0,result]}

def serve(r):
    global tick
    path=urlparse(r.request.url).path
    if path=='/':
        return r.fulfill(body=html,content_type='text/html')
    if path.endswith('/cgi-exec'):
        cmd=parse_qs(r.request.post_data)['command'][0]
        if 'dementre-zapret' in cmd:
            calls.append(cmd)
            if cmd.endswith(' latest'):
                return r.fulfill(json=dict(status='available',revision='a'*40,version='8.123'))
            return r.fulfill(json=dict(status='installed'))
        tick+=1
        data=f'cpu {tick*30} 0 0 {tick*70} 0 0 0 0\n'
        for pid,_,cmd,cpu,ram in items:
            data+=f'proc {pid} {start if pid==23 else 2} {cpu*tick} {ram} {int(pid==55)} {cmd.split()[0].split("/")[-1]}\n'
        return r.fulfill(body=data,content_type='text/plain')
    if r.request.method=='POST':
        req=r.request.post_data_json
        return r.fulfill(json=[rpc(q) for q in req] if isinstance(req,list) else rpc(req))
    if path.startswith('/luci-static/'):
        for base in (htdocs,root/'www'):
            file=base/path[1:]
            if file.is_file():
                return r.fulfill(path=file)
    return r.fulfill(json={})

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=which('chromium'))
    page=browser.new_page()
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('**/*',serve)
    page.set_default_timeout(5000)
    page.goto('http://luci.test/')
    panel=page.locator('#dm-processes')
    rows=panel.locator('tbody tr')
    expect(rows).to_have_count(len(items))
    panel.get_by_text('Пауза',exact=True).click()
    panel.get_by_text('Обновить',exact=True).click()
    expect(panel.locator('.dp-cpu strong')).to_have_text('30%')
    expect(panel.locator('.dp-ram strong')).to_have_text('75%')
    expect(rows.first).to_have_attribute('data-pid','12')
    panel.locator('.dp-ram button').click()
    expect(rows.first).to_have_attribute('data-pid','23')
    rows.first.click()
    expect(panel.locator('.dp-summary')).to_contain_text('/var/etc/')
    for width in [1366,855,390,320]:
        page.set_viewport_size(dict(width=width,height=768))
        assert panel.evaluate("""el => el.scrollWidth <= el.clientWidth+1 &&
            el.querySelector('.dp-scroll').scrollWidth <= el.querySelector('.dp-scroll').clientWidth+1 &&
            document.documentElement.scrollWidth <= innerWidth+1"""),width
        if len(sys.argv)>2:
            panel.screenshot(path=f'{sys.argv[2]}-{width}.png')
    search=panel.locator('input')
    search.fill('dnsmasq')
    expect(rows).to_have_count(1)
    panel.get_by_text('Завершить',exact=True).click()
    start=99
    page.locator('.modal').get_by_text('Завершить',exact=True).click()
    expect(panel.locator('.dp-actions button')).to_have_count(0)
    assert not calls
    search.fill('120')
    rows.first.click()
    expect(panel.locator('.dp-summary i')).to_have_count(0)
    expect(panel.locator('.dp-summary')).to_contain_text('<i>data</i>')
    search.fill('procd')
    rows.first.click()
    expect(panel.locator('.dp-actions button')).to_have_count(0)
    page.evaluate("L.require('dementre-zapret').then(m=>m.open())")
    expect(page.locator('.dm-zm-modal')).to_contain_text('8.123')
    assert calls == ['/usr/libexec/dementre-zapret latest']
    page.locator('.dm-zm-modal').get_by_text('Установить',exact=True).click()
    expect(page.locator('.dm-zm-modal')).to_contain_text('Zapret Manager установлен')
    assert not errors,errors
    browser.close()
print('Список процессов и выбор версии Zapret Manager проверены')
