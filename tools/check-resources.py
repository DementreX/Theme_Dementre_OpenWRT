"""Проверка панели ресурсов с тестовыми показаниями роутера."""
import argparse
import os
import subprocess
import tempfile
from pathlib import Path
from shutil import which
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument("www", type=Path, help="каталог www из файловой системы OpenWrt")
www = parser.parse_args().www
htdocs = Path(__file__).resolve().parents[1] / "htdocs"
html = """<!DOCTYPE html><html lang="ru" data-darkmode="true">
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
<body class="dm-admin" data-page="admin-dementre-resources">
<div id="maincontent" class="container">
<script src="/luci-static/resources/luci.js"></script>
<script>
const path = ['admin','dementre-resources'];
L = new LuCI({scriptname:'/cgi-bin/luci',media:'/luci-static/dementre',
    resource:'/luci-static/resources',requestpath:path,dispatchpath:path,pollinterval:5,
    ubuspath:'/ubus/',sessionid:'test',nodespec:{satisfied:true,readonly:false}});
</script>
<div id="view"><script>L.require('ui').then(ui => ui.instantiateView('dementre-resources'));</script></div>
</div></body></html>"""


def check_sensor_sources():
    # Изолированное дерево sysfs: настоящая thermal zone и её hwmon-экспорт,
    # отдельный hwmon-чип, каналы Wi-Fi и неизвестная температура.
    source = (htdocs.parent / "root/usr/libexec/dementre-monitor").read_text()
    start = source.index("\t# Один вызов iw на весь снимок;")
    end = source.index("\n\t;;\nnetwork)", start)
    with tempfile.TemporaryDirectory() as work:
        base = Path(work)
        sys = base / "sys"
        def write(path, value):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(str(value) + "\n")
        def link(path, target):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.symlink_to(target, target_is_directory=True)
        thermal = sys / "devices/virtual/thermal/thermal_zone0"
        write(thermal / "type", "cpu-thermal")
        write(thermal / "temp", 61600)
        link(sys / "class/thermal/thermal_zone0", thermal)
        mirror = thermal / "hwmon/hwmon0"
        write(mirror / "name", "cpu_thermal")
        write(mirror / "temp1_input", 61300)
        link(sys / "class/hwmon/hwmon0", mirror)
        soc = sys / "devices/virtual/thermal/thermal_zone1"
        write(soc / "type", "soc-thermal")
        write(soc / "temp", 61600)
        link(sys / "class/thermal/thermal_zone1", soc)
        independent = sys / "devices/platform/extra/hwmon/hwmon1"
        write(independent / "name", "cpu-thermal")
        write(independent / "temp1_input", 61600)
        link(sys / "class/hwmon/hwmon1", independent)
        # Тот же файл доступен через ещё один символьный путь.
        link(sys / "class/hwmon/hwmon9", independent)
        for i in (0,1,2):
            radio = sys / f"devices/platform/radio{i}/ieee80211/phy{i}/hwmon/hwmon{i+2}"
            write(radio / "name", "mt76")
            write(radio / "temp1_input", 48000)
            link(sys / f"class/hwmon/hwmon{i+2}", radio)
        unknown = sys / "devices/platform/unknown/hwmon/hwmon5"
        write(unknown / "name", "board-sensor")
        write(unknown / "temp1_input", 42000)
        link(sys / "class/hwmon/hwmon5", unknown)
        iw = base / "iw"
        iw.write_text("#!/bin/sh\nprintf '%s\\n' 'phy#0' '  channel 36 (5180 MHz)' 'phy#1' '  channel 1 (2412 MHz)' 'phy#2' '  channel 5 (5975 MHz)'\n")
        iw.chmod(0o755)
        env = dict(os.environ, PATH=str(base) + ":" + os.environ.get("PATH",""))
        fragment = source[start:end].replace("/sys/", str(sys) + "/")
        def read():
            raw = subprocess.check_output(["sh","-c",fragment,"sensor-test","resources"],env=env,text=True)
            records = [line.split(" ",3) for line in raw.splitlines() if line.startswith("tempid ")]
            return {path:(value,label) for _,path,value,label in records}, records
        readings, records = read()
        assert len(records)==len(readings)==7, records
        assert str(mirror / "temp1_input") not in readings, readings
        assert readings[str(thermal / "temp")]==("61600","cpu-thermal")
        assert readings[str(soc / "temp")]==("61600","soc-thermal")
        assert readings[str(independent / "temp1_input")]==("61600","cpu-thermal")
        assert {label for _,label in readings.values()}>={"Wi-Fi 2.4 GHz","Wi-Fi 5 GHz","Wi-Fi 6 GHz","board-sensor"}
        iw.write_text("#!/bin/sh\nprintf '%s\\n' 'phy#0' '  channel 1 (2412 MHz)'\n")
        changed,_ = read()
        assert set(changed)==set(readings), changed
        assert {label for _,label in changed.values()}>={"Wi-Fi 2.4 GHz","Wi-Fi phy1","Wi-Fi phy2"}
        # iw dev пуст: поддерживаемый диапазон определяем по wiphy, а не номеру PHY.
        iw.write_text("""#!/bin/sh
case "$1" in
    dev) exit 0 ;;
    phy)
        case "$2" in
            phy0) printf '%s\\n' 'Wiphy phy0' '  * 5180.0 MHz [36] (disabled)' '  * 5200 MHz [40]' ;;
            phy1) printf '%s\\n' 'Wiphy phy1' '  * 2412.0 MHz [1]' ;;
            phy2) printf '%s\\n' 'Wiphy phy2' '  * 5975.0 MHz [5]' ;;
        esac ;;
esac
""")
        inactive,_ = read()
        assert set(inactive)==set(readings), inactive
        assert {label for _,label in inactive.values()}>={"Wi-Fi 2.4 GHz","Wi-Fi 5 GHz","Wi-Fi 6 GHz"}
        # Активный диапазон важнее аппаратного; многодиапазонный без активного
        # интерфейса сохраняет phyN. Неизвестные данные тоже не угадываем.
        iw.write_text("""#!/bin/sh
case "$1" in
    dev) printf '%s\\n' 'phy#0' '  channel 1 (2412 MHz)' ;;
    phy)
        case "$2" in
            phy0) printf '%s\\n' '  * 5180 MHz [36]' ;;
            phy1) printf '%s\\n' '  * 2412.0 MHz [1]' '  * 5180 MHz [36]' ;;
        esac ;;
esac
""")
        mixed,_ = read()
        assert set(mixed)==set(readings), mixed
        assert {label for _,label in mixed.values()}>={"Wi-Fi 2.4 GHz","Wi-Fi phy1","Wi-Fi phy2"}
    print("Проверены канонические источники температуры, дубли thermal/hwmon и диапазоны Wi-Fi")


def check_connection_sources():
    source = (htdocs.parent / "root/usr/libexec/dementre-monitor").read_text()
    with tempfile.TemporaryDirectory() as work:
        base = Path(work)
        netfilter = base / "proc/sys/net/netfilter"
        netfilter.mkdir(parents=True)
        count = netfilter / "nf_conntrack_count"
        limit = netfilter / "nf_conntrack_max"
        # Отдельно подменяем корень sysfs, не меняя /proc/sys.
        script = source.replace("/sys/class/", work+"/sys/class/").replace("/proc/", work+"/proc/")
        def read():
            raw = subprocess.check_output(["sh","-c",script,"monitor-test","resources"],text=True)
            return [line for line in raw.splitlines() if line.startswith(("count ","max "))]
        count.write_text("0\n")
        limit.write_text("16384\n")
        assert read()==["count 0","max 16384"]
        count.write_text("1234")
        limit.unlink()
        assert read()==["count 1234"]
        count.write_text("-1\n")
        assert read()==[]
        # Файлы sysctl могут отдавать EOF при повторном read(2) с ненулевой позиции.
        real = Path("/proc/sys/net/netfilter/nf_conntrack_max")
        if os.access(real,os.R_OK):
            limit.symlink_to(real)
            assert read()==["max "+real.read_text().strip()]
    print("Проверены счётчики соединений и чтение sysctl")


check_connection_sources()
check_sensor_sources()

tick = 0
traffic_tick = 0
traffic_burst = None
missing_snapshot = False
sensor_case = None
connection_lines = "count 213\nmax 16384\n"

router_layout = ''
selected_stats = ['volume','latency','signal','rsrp','sinr','temp']
trash=512
no_modem=False
interrupted=False
interval=60
retention_days=1
retention_months=0
clock_offset=0
methods=[]
fail_save = False
process_read = process_write = True
process_calls = []
process_start = 30
extra_processes = [
    (1,'root','procd',1024), (37,'root','[kworker]',0),
    (40,'root','rpcd',900), (42,'network','netifd',712), (49,'root','ubusd',400),
    (56,'root','hostapd',1456), (64,'root','wpa_supplicant',1100), (89,'root','dropbear',1200),
    (98,'root','nfqws',800), (101,'root','logd',612), (123,'root','ntpd',400),
    (152,'root','odhcpd',360), (166,'root','steer',720), (188,'root','steerd',650),
    (220,'root','tg-ws-proxy',3890), (224,'root','watchdog',628)
]

def rpc(request):
    global router_layout,selected_stats,trash,interval,retention_days,retention_months
    params = request.get('params',[])
    result = {}
    if len(params)>=4:
        obj, method = params[1:3]
        if obj == 'dementre.stats':
            methods.append(method)
            if method == 'configure':
                selected_stats=params[3]['metrics'].split(',')
                interval=int(params[3]['seconds'])
                retention_days=int(params[3]['days'])
                retention_months=int(params[3]['months'])
            if method == 'clean':
                trash=0
            rows = [dict(t=1798100000+i*60,dev='wan',other='wwan',secondary=30+i%7,latency=50+i%12,cpu=30,ram=75,cputemp=59,signal=65+i%8,
                         rsrp=-84-i%3,sinr=7+i%4,temp=51+i%6) for i in range(120)]
            if no_modem:
                rows = [dict(t=1798100000,dev='wan',latency=29.8),dict(t=1798100010,dev='wan',latency=28.3)]
            hours=[]
            if interrupted:
                hours=[dict(t=1798100000-7200,first=1798100000-7800,step=3600,ram=76,cpu=3)]
                rows=[dict(t=1798100000,step=10,ram=77,cpu=5)]+[
                    dict(t=1798105476+i*10,step=10,dev='wan' if i==0 else 'wwan',ram=80+i,cpu=None if not i else 5+i)
                    for i in range(3)]
            result = dict(enabled=selected_stats,trash=trash,seconds=interval,days=retention_days,months=retention_months,
                          now=rows[-1]['t']+clock_offset,monthCutoff=rows[-1]['t']+clock_offset-30*86400,keep=False,stats=dict(hours=hours,hourCount=2 if interrupted else 0,month='2026-12',rx=90000000000,tx=31000000000,rows=rows))
            if method=='history':
                assert params[3]['before']==str(1798100000-7200)
                result={'hours':[dict(t=1798100000-10800,step=3600,ram=67,cpu=5)]}
        if obj == 'dementre.layout':
            if method == 'save' and not fail_save:
                router_layout = params[3]['widgets']
            result = {'widgets':router_layout}
        if method == 'access':
            target = params[3].get('object')
            result = {'access': process_write if target == '/bin/kill' else process_read if target == 'luci' else True}
        if method == 'getProcessList':
            process_calls.append(method)
            assert process_read
            items=[(12,'root','uhttpd -f -p 80',1024),(23,'dnsmasq','dnsmasq -C /etc/dnsmasq.conf',5120),*extra_processes]
            result={'result':[dict(PID=str(pid),USER=user,STAT='R' if pid==12 else 'S',
                     COMMAND=cmd if cmd.startswith('[') else '/usr/sbin/'+cmd) for pid,user,cmd,_ in items]}
        if method == 'exec' and params[3].get('command')=='/bin/kill':
            process_calls.append(params[3])
            result={'code':0}
        if method == 'getDHCPLeases':
            result = {'dhcp_leases':[{'ipaddr':'192.168.1.5','expires':300}]}
        if method == 'board':
            result = {'model':'Netis NX31'}
        if method == 'info':
            result = {'uptime':40000, 'memory':{'total':268435456,'free':67108864},'load':[32768,16384,8192],
                      'root':{'used':1048576,'total':2097152},'tmp':{'used':20480,'total':131072}}
        if method == 'dump':
            result = {'interface':[{'interface':name,'l3_device':name,'up':True} for name in ['wan','lan']]}
    return {'jsonrpc':'2.0','id':request['id'],'result':[0,result]}


def route(r):
    global tick, traffic_tick
    path = urlparse(r.request.url).path
    if path.endswith('/cgi-exec'):
        command = parse_qs(r.request.post_data or '').get('command',[''])[0]
        if command.endswith(' traffic'):
            traffic_tick += 1
            n = traffic_tick
            if traffic_burst is not None:
                rx=1250000000+traffic_burst*31250+(n-traffic_burst)*12345000
                tx=2500000000+traffic_burst*62500+(n-traffic_burst)*18923000
                return r.fulfill(body=f"time {n*0.25}\nnet wan {rx} {tx}\n",content_type='text/plain')
            return r.fulfill(body=f"time {n*0.25}\nnet wan {1250000000+n*31250} {2500000000+n*62500}\nnet lan {125000000+n*93750} 0\n",content_type='text/plain')
        tick += 1
        if missing_snapshot:
            return r.fulfill(body='',content_type='text/plain')
        data = f"time {tick*3}\ncpu {tick*30} 0 0 {tick*70} 0 0 0 0\ncpu0 {tick*30} 0 0 {tick*70} 0 0 0 0\nnet wan {tick*375000} {tick*750000}\nnet lan {tick*1125000} 0\n{connection_lines}"
        data += f'proc 12 20 {tick*10} 1024 0 uhttpd\nproc 23 {process_start} {tick*2} 5120 0 dnsmasq\nzram 167772160 31457280 12582912 15728640\n'
        for pid,_,name,rss in extra_processes:
            data += f'proc {pid} 2 {tick if pid==40 else 0} {rss} {int(pid==37)} {name}\n'
        if sensor_case is not None:
            for sensor_id, value, label in sensor_case:
                data += f'tempid {sensor_id} {value} {label}\n'
                if value != '-':
                    data += f'{value} {label}\n'
            return r.fulfill(body=data,content_type='text/plain')
        if tick<=2:
            data += '48000 Wi-Fi 2.4 GHz\n48000 Wi-Fi 5 GHz\n'
        return r.fulfill(body=data+('53200 cpu-thermal' if tick<=2 else ''),content_type='text/plain')

    if r.request.method == "POST":
        data = r.request.post_data_json
        return r.fulfill(json=[rpc(q) for q in data] if isinstance(data, list) else rpc(data))
    if path == "/cgi-bin/luci/admin/dementre-stats":
        return r.fulfill(body=html.replace('dementre-resources','dementre-stats'), content_type="text/html")
    if path == "/cgi-bin/luci/admin/dementre-resources":
        return r.fulfill(body=html, content_type="text/html")
    if path.startswith("/luci-static/"):
        for base in (htdocs, www):
            file = base / path[1:]
            if file.is_file():
                return r.fulfill(path=file)
    return r.fulfill(json={})


def check_full_width(page):
    assert page.locator('#dm-resources').evaluate("""panel => {
        const widgets = panel.querySelectorAll('.dm-res-overview, .dm-res-grid, .dm-res-more');
        return [...widgets].every(group => [...group.children].every(card =>
            card.hidden || Math.abs(card.getBoundingClientRect().width - panel.clientWidth) <= 1));
    }""")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"))
    page = browser.new_page(viewport={"width": 320, "height": 844})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", route)
    page.set_default_timeout(8000)
    page.goto("http://luci.test/cgi-bin/luci/admin/dementre-resources")

    expect(page.locator('.dm-res-ram > strong')).to_contain_text('75')
    expect(page.locator('.dm-res-ram > small')).to_have_text('Занято 192 из 256 MiB')
    expect(page.locator('.dm-res-storage')).to_contain_text('1 / 2 GiB')
    expect(page.locator('.dm-res-storage')).to_contain_text('20 / 128 MiB')
    expect(page.locator('.dm-res-cpu > strong')).to_have_text('30 %',timeout=9000)
    expect(page.locator('.dm-res-temp > strong')).to_contain_text('53,2')
    expect(page.locator('.dm-res-rx h3')).to_have_text('Сеть')
    expect(page.locator('.dm-res-rx > strong')).to_contain_text('↓ 1')
    before=traffic_tick
    page.wait_for_timeout(1100)
    assert traffic_tick>=before+2, (before,traffic_tick)
    connections = page.locator('.dm-res-count')
    expect(connections).to_contain_text('DHCPv4) · 1')
    expect(connections).to_contain_text('Сейчас · 213 из 16 384')
    expect(connections.locator('progress')).to_have_js_property('value',213)
    expect(connections.locator('progress')).to_have_js_property('max',16384)
    expect(page.locator('.dm-res-rx')).to_contain_text('пик 2 Mbps')
    expect(page.get_by_label('Объём трафика по счётчикам интерфейса')).to_contain_text('↓ 1,25 GB / ↑ 2,5 GB')
    expect(page.locator('.dm-res-zstats')).to_contain_text('30 MiB')
    expect(page.locator('.dm-res-zstats')).to_contain_text('2,5×')
    expect(page.locator('.dm-res-sensors')).to_contain_text('Wi-Fi 5 ГГц')
    tasks = page.locator('#dm-processes.dm-res-tasks')
    rows = tasks.locator('tbody tr[data-pid]')
    first = rows.first
    expect(rows).to_have_count(2+len(extra_processes))
    expect(tasks.locator('.dp-cpu strong')).to_have_text('30%')
    expect(tasks.locator('.dp-ram strong')).to_have_text('75%')
    expect(first).to_contain_text('uhttpd')
    expect(first).to_contain_text('10%')
    expect(first.locator('.dp-owner')).to_have_text('root')
    expect(first.locator('.dp-component')).to_contain_text('Панель и LuCI')
    tasks.locator('.dp-ram button').click()
    expect(first).to_contain_text('dnsmasq')
    expect(tasks.locator('th.dp-ram')).to_have_attribute('aria-sort','descending')
    picker=page.get_by_role('combobox',name='Сетевой интерфейс')
    assert picker.bounding_box()['height'] >= 44
    picker.select_option('lan')
    expect(page.locator('.dm-res-rx > strong')).to_contain_text('↓ 3',timeout=8500)
    expect(page.locator('.dm-res-rx')).to_contain_text('0 Kbps')
    expect(page.get_by_label('Объём трафика по счётчикам интерфейса')).to_contain_text('MB')
    expect(page.locator('.dm-res-temp small')).to_have_text('Датчик недоступен')
    page.get_by_role('button',name='Пауза',exact=True).click()
    expect(page.get_by_role('button',name='Продолжить',exact=True)).to_be_visible()
    page.get_by_role('combobox',name='Период графиков').select_option('15')
    expect(page.locator('.dm-res-cpu .dm-res-axis')).to_contain_text('15 мин')
    probe = page.locator('.dm-res-cpu .dm-probe')
    probe.click()
    expect(probe.locator('output')).to_contain_text('30 %')
    probe.press('End')
    expect(probe.locator('output')).to_contain_text('30 %')
    probe.press('Escape')
    expect(probe.locator('output')).to_be_hidden()
    expect(page.locator('.dm-res-ram .dm-res-summary')).to_contain_text('Сред. 75')
    search = page.get_by_role('searchbox',name='Поиск процессов')
    for query in ('12','uHTTP','панель','-f -p 80'):
        search.fill(query)
        expect(first).to_contain_text('uhttpd')
        expect(rows).to_have_count(2 if query=='панель' else 1)
    search.fill('network')
    expect(rows).to_have_count(1)
    expect(first).to_contain_text('netifd')
    search.fill('нет-такой-программы')
    expect(tasks.locator('tbody')).to_have_text('Нет процессов')
    search.fill('')
    expect(first).to_contain_text('dnsmasq')
    first.press('Enter')
    expect(first).to_have_attribute('aria-selected','true')
    expect(tasks.locator('.dp-summary')).to_contain_text('/etc/dnsmasq.conf')
    expect(tasks.locator('.dp-actions button')).to_have_count(3)
    for width in [320,390,768,1366]:
        page.set_viewport_size(dict(width=width,height=900))
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        check_full_width(page)
        assert tasks.locator('.dp-scroll').evaluate('e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight>e.clientHeight'),width
        assert tasks.locator('th.dp-ram').evaluate("e=>getComputedStyle(e).position==='sticky'")
    tasks.locator('.dp-component button').click()
    expect(tasks.locator('th.dp-component')).to_have_attribute('aria-sort','ascending')
    tasks.get_by_text('Завершить',exact=True).click()
    process_start = 99
    page.locator('.modal').get_by_text('Завершить',exact=True).click()
    expect(tasks.locator('.dp-actions button')).to_have_count(0)
    assert all(c=='getProcessList' for c in process_calls)
    for pid in (1,37):
        tasks.locator(f'tr[data-pid="{pid}"]').click()
        expect(tasks.locator('.dp-actions button')).to_have_count(0)
    tasks.get_by_role('button',name='Пауза списка процессов').click()
    last_calls = len(process_calls)
    delay=page.get_by_label('Интервал замера трафика')
    motion=page.get_by_label('Анимация скорости')
    expect(delay).to_have_value('250')
    expect(motion).to_have_value('smooth')
    delay.select_option('2000')
    motion.select_option('off')
    frequency = page.get_by_role('combobox',name='Частота обновления')
    expect(frequency).to_have_value('3000')
    assert frequency.locator('option').evaluate_all("els=>els.map(e=>e.value)")==['500','1000','2000','3000']
    # Меняем интервал в режиме паузы: запросы не должны возобновляться.
    before=tick
    before_net=traffic_tick
    frequency.select_option('500')
    page.wait_for_timeout(1200)
    assert tick==before, (before,tick)
    assert traffic_tick==before_net, (before_net,traffic_tick)
    page.get_by_role('button',name='Продолжить',exact=True).click()
    expect(page.locator('.dm-res-head > span')).to_contain_text('0,5 сек')
    before=tick
    page.wait_for_timeout(2200)
    assert tick>=before+2, (before,tick)
    assert len(process_calls) == last_calls
    tasks.get_by_role('button',name='Продолжить обновление списка').click()
    expect(tasks.locator('button[aria-label="Обновить список процессов"]')).to_be_enabled()
    assert len(process_calls)>last_calls
    frequency.select_option('1000')
    expect(page.locator('.dm-res-head > span')).to_contain_text('1 сек')
    frequency.select_option('2000')
    expect(page.locator('.dm-res-head > span')).to_contain_text('2 сек')
    page.reload()
    expect(page.get_by_role('combobox',name='Период графиков')).to_have_value('15')
    expect(frequency).to_have_value('2000')
    expect(delay).to_have_value('2000')
    expect(motion).to_have_value('off')
    expect(page.locator('.dm-res-head > span')).to_contain_text('2 сек')
    # Оба набора и произвольная комбинация.
    widgets = page.locator('#dm-resource-widgets')
    expect(page.locator('[data-dm-widget="ring-cpu"]')).to_be_hidden()
    widgets.click()
    page.get_by_role('button',name='Набор 2',exact=True).click()
    fail_save = True
    page.get_by_role('button',name='Сохранить',exact=True).click()
    expect(page.get_by_text('Не удалось сохранить раскладку',exact=False)).to_be_visible()
    assert router_layout == ''
    fail_save = False
    page.get_by_role('button',name='Сохранить',exact=True).click()
    expect(page.locator('[data-dm-widget="ring-cpu"]')).to_be_visible()
    expect(page.locator('[data-dm-widget="cpu"]')).to_be_hidden()
    expect(page.locator('[data-dm-widget="combined"] svg path')).to_have_count(3)
    page.locator('.dm-res-combined .dm-probe').press('End')
    expect(page.locator('.dm-res-combined output')).to_contain_text('RAM 75 %')
    check_full_width(page)
    expect(page.locator('[data-dm-widget="core-panel"]')).to_contain_text('Ядро 1')
    expect(page.locator('[data-dm-widget="ring-flash"]')).to_contain_text('1 / 2 GiB')
    expect(page.locator('[data-dm-widget="ring-ram"]')).to_contain_text('192 MiB / 256 MiB')
    widgets.click()
    page.locator('.dm-res-widget-list input[value="cpu"]').check()
    page.locator('.dm-res-widget-list input[value="rx"]').uncheck()
    page.locator('.dm-res-widget-list input[value="memory"]').uncheck()
    page.get_by_role('button',name='Сохранить',exact=True).click()
    expect(page.locator('[data-dm-widget="cpu"]')).to_be_visible()
    expect(page.locator('[data-dm-widget="ring-cpu"]')).to_be_visible()
    expect(page.locator('[data-dm-widget="memory"]')).to_be_hidden()
    expect(page.locator('[data-dm-widget="rx"]')).to_be_hidden()
    before=traffic_tick
    page.wait_for_timeout(1200)
    assert traffic_tick==before
    tasks.get_by_role('button',name='Пауза списка процессов').click()
    process_write=False
    other = browser.new_page()
    other.route("**/*",route)
    other.goto(page.url)
    expect(other.locator('[data-dm-widget="ring-cpu"]')).to_be_visible()
    expect(other.locator('[data-dm-widget="cpu"]')).to_be_visible()
    expect(other.locator('[data-dm-widget="rx"]')).to_be_hidden()
    restricted = other.locator('#dm-processes')
    expect(restricted.locator('tr[data-pid="12"] .dp-owner')).to_have_text('root')
    restricted.locator('tr[data-pid="12"]').click()
    expect(restricted.locator('.dp-actions button')).to_have_count(0)
    process_read=False
    other.reload()
    expect(restricted.locator('tr[data-pid="12"] .dp-owner')).to_have_text('—')
    restricted.locator('tr[data-pid="12"]').click()
    expect(restricted.locator('.dp-actions button')).to_have_count(0)
    expect(restricted.locator('.dp-link')).to_be_hidden()
    other.close()
    process_read=process_write=True
    page.reload()
    expect(page.locator('[data-dm-widget="cpu"]')).to_be_visible()
    expect(page.locator('[data-dm-widget="ring-cpu"]')).to_be_visible()
    expect(page.locator('[data-dm-widget="rx"]')).to_be_hidden()
    for width in [320,390,768,1366]:
        page.set_viewport_size(dict(width=width,height=900))
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        check_full_width(page)
    widgets.click()
    page.get_by_role('button',name='Отключить все',exact=True).click()
    page.get_by_role('button',name='Сохранить',exact=True).click()
    expect(page.locator('.dm-res-empty')).to_be_visible()
    assert router_layout == 'none'
    page.reload()
    expect(page.locator('.dm-res-empty')).to_be_visible()
    before=tick
    page.wait_for_timeout(2400)
    assert tick==before
    widgets.click()
    page.get_by_role('button',name='Набор 1',exact=True).click()
    page.get_by_role('button',name='Сохранить',exact=True).click()
    expect(page.locator('[data-dm-widget="cpu"]')).to_be_visible()
    expect(page.locator('[data-dm-widget="ring-cpu"]')).to_be_hidden()
    # CPU и SoC различаются по типу, а не по температуре.
    id1='/sys/class/thermal/thermal_zone0/temp'
    id2='/sys/class/thermal/thermal_zone1/temp'
    sensor_case=[(id1,61600,'cpu-thermal'),(id2,61300,'soc-thermal')]
    page.reload()
    frequency.select_option('500')
    sensor1=page.locator(f'[data-sensor-id="{id1}"]')
    sensor2=page.locator(f'[data-sensor-id="{id2}"]')
    expect(sensor1.locator('strong')).to_have_text('61,6 °C')
    expect(sensor1.locator('span').first).to_have_text('Процессор')
    expect(sensor2.locator('strong')).to_have_text('61,3 °C')
    expect(sensor2.locator('span').first).to_have_text('Системный чип')
    handle=sensor2.element_handle()
    sensor_case=[(id2,61600,'soc-thermal'),(id1,61600,'cpu-thermal')]
    expect(sensor2.locator('strong')).to_have_text('61,6 °C')
    expect(page.locator('.dm-res-sensors .dm-res-meter')).to_have_count(2)
    assert handle.evaluate('e=>e.isConnected')
    expect(sensor2.locator('span').first).to_have_text('Системный чип')
    sensor_case=[(id1,61700,'cpu-thermal'),(id2,'-','soc-thermal')]
    expect(sensor2.locator('strong')).to_have_text('—')
    expect(sensor1.locator('strong')).to_have_text('61,7 °C')
    sensor_case=[(id1,61800,'cpu-thermal')]
    expect(sensor1.locator('strong')).to_have_text('61,8 °C')
    expect(sensor2.locator('strong')).to_have_text('—')
    assert handle.evaluate('e=>e.isConnected')
    sensor_case=[(id2,61400,'soc-thermal'),(id1,61900,'cpu-thermal')]
    expect(sensor2.locator('strong')).to_have_text('61,4 °C')
    expect(sensor2.locator('span').first).to_have_text('Системный чип')
    expect(page.locator('.dm-res-sensors .dm-res-meter')).to_have_count(2)
    assert handle.evaluate('e=>e.isConnected')
    # Одинаковые названия разных физических каналов тоже сохраняются.
    id3='/sys/devices/platform/another/hwmon/hwmon3/temp1_input'
    wifi='/sys/devices/platform/radio/ieee80211/phy0/hwmon0/temp1_input'
    sensor_case=[(id1,61900,'cpu-thermal'),(id2,61400,'soc-thermal'),(id3,61900,'cpu-thermal'),(wifi,48000,'Wi-Fi phy0')]
    third=page.locator(f'[data-sensor-id="{id3}"]')
    radio=page.locator(f'[data-sensor-id="{wifi}"]')
    expect(third.locator('span').first).to_have_text('Процессор (2)')
    expect(radio.locator('span').first).to_have_text('Wi-Fi')
    sensor_case=[(id1,61900,'cpu-thermal'),(id2,61400,'soc-thermal'),(id3,61900,'cpu-thermal'),(wifi,48000,'Wi-Fi 5 GHz')]
    expect(radio.locator('span').first).to_have_text('Wi-Fi 5 ГГц')
    expect(page.locator('.dm-res-sensors .dm-res-meter')).to_have_count(4)
    # Адрес MDIO не обозначает номер порта. Равные показания разных радиомодулей сохраняются.
    mdio='/sys/devices/platform/ethernet/mdio_bus/mdio_bus:01/hwmon/hwmon1/temp1_input'
    wifi5='/sys/devices/platform/radio/ieee80211/phy1/hwmon1/temp1_input'
    sensor_case=[(id1,63400,'cpu-thermal'),(mdio,60500,'mdio_bus:01'),
                 (wifi,52000,'Wi-Fi 2.4 GHz'),(wifi5,52000,'Wi-Fi 5 GHz')]
    page.set_viewport_size(dict(width=390,height=844))
    page.reload()
    gauges=page.locator('.dm-res-sensors')
    labels=gauges.locator('.dm-res-meter > div:first-child > span')
    expect(labels).to_have_text(['Процессор','Чип Ethernet','Wi-Fi 2,4 ГГц','Wi-Fi 5 ГГц'])
    expect(gauges.locator('strong')).to_have_text(['63,4 °C','60,5 °C','52 °C','52 °C'])
    expect(gauges.locator('[data-sensor-id="'+mdio+'"]')).to_have_attribute('title','mdio_bus:01\n'+mdio)
    expect(page.locator('.dm-res-temp small')).to_have_text('Процессор')
    if os.getenv('DM_SENSOR_PREVIEW'):
        gauges.screenshot(path=os.environ['DM_SENSOR_PREVIEW'])
    page.set_viewport_size(dict(width=320,height=844))
    frequency.select_option('500')
    sensor_case.extend([('/sys/extra/a',45600,'temp1_input'),('/sys/extra/b',44500,'unknown_chip')])
    expect(labels.last).to_have_text('Дополнительный датчик (2)')
    assert gauges.evaluate('''card=>[...card.querySelectorAll('.dm-res-meter')].every(row=>{
        const text=row.querySelector('span').getBoundingClientRect(), value=row.querySelector('strong').getBoundingClientRect();
        return text.right<=value.left && value.right<=card.getBoundingClientRect().right && row.scrollWidth<=row.clientWidth;
    })''')

    # При отсутствии счётчика сохраняем DHCP. Возобновление замеров не требует перезагрузки.
    connection_lines = ''
    page.set_viewport_size(dict(width=390,height=844))
    page.reload()
    frequency.select_option('500')
    expect(connections).to_contain_text('Счётчик соединений недоступен')
    expect(connections).to_contain_text('DHCPv4) · 1')
    expect(connections.locator('.dm-plot')).to_be_hidden()
    expect(connections.locator('.dm-res-axis')).to_be_hidden()
    expect(connections.locator('.dm-key')).to_be_hidden()
    connection_lines = 'count 0\n'
    expect(connections).to_contain_text('Сейчас · 0')
    expect(connections.locator('progress')).to_be_hidden()
    expect(connections.locator('.dm-plot')).to_be_visible()
    expect(connections.locator('.dm-key')).to_have_text('0')
    connection_lines = 'count 444\nmax 15360\n'
    expect(connections).to_contain_text('Сейчас · 444 из 15 360')
    expect(connections.locator('progress')).to_be_visible()
    expect(connections.locator('.dm-plot svg path').first).to_be_visible()
    connection_lines = 'max 15360\n'
    expect(connections).to_contain_text('Счётчик соединений недоступен · Лимит 15 360')
    expect(connections.locator('progress')).to_be_hidden()
    expect(connections.locator('.dm-plot')).to_be_visible()
    expect(connections.locator('.dm-res-summary')).to_contain_text('Макс. 444')

    # Смена разрядности шкалы и сбой основного опроса не должны сдвигать страницу.
    connection_lines = 'count 444\nmax 15360\n'
    expect(connections.locator('progress')).to_be_visible()
    page.get_by_label('Интервал замера трафика').select_option('250')
    chart = page.locator('.dm-res-rx')
    page.wait_for_function("() => document.querySelector('.dm-res-rx svg path.dm-res-in')?.getAttribute('d').includes('L')")
    chart.evaluate("e => e.scrollIntoView()")
    page.evaluate("""() => {
        const card=document.querySelector('.dm-res-rx');
        const plot=card.querySelector('.dm-probe'), speed=card.querySelector('.dm-key > span'),
            line=plot.querySelector('path.dm-res-in'), table=document.querySelector('.dm-res-tasks');
        window.sampleLayout=()=>[scrollY,card.offsetHeight,plot.clientWidth,table.offsetTop,
            line.isConnected,speed.isConnected];
    }""")
    before = page.evaluate('sampleLayout()')
    traffic_burst=traffic_tick
    expect(chart.locator('.dm-key')).to_contain_text('пик 395,04 Mbps')
    assert page.evaluate('sampleLayout()')==before
    missing_snapshot=True
    expect(page.locator('.dm-res-head')).to_contain_text('показан последний замер')
    expect(connections.locator('progress')).to_be_visible()
    assert page.evaluate('sampleLayout()')==before
    missing_snapshot=False
    expect(page.locator('.dm-res-head')).to_contain_text('Обновлено')
    assert page.evaluate('sampleLayout()')==before
    page.close()

    stats = browser.new_page(viewport={"width":1366,"height":900})
    stats.route("**/*",route)
    stats.goto("http://luci.test/cgi-bin/luci/admin/dementre-stats")
    advanced = stats.locator('.dm-advanced')
    expect(advanced.locator('.dm-stat-head strong')).to_have_text('121 GB')
    expect(advanced.locator('svg linearGradient')).to_have_count(6)
    expect(advanced.locator('.dm-ticks span')).to_have_count(25)
    expect(advanced.locator('.dm-key:visible').last).to_contain_text('56 °C')
    for width in [1366,390,320]:
        stats.set_viewport_size(dict(width=width,height=900))
        assert stats.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        if os.getenv('DM_PREVIEW'):
            advanced.screenshot(path=f'/tmp/chart{width}.png')
    advanced.locator('summary').click()
    expect(advanced.locator('.dm-options input')).to_have_count(36)
    advanced.locator('input[value=cpu]').check()
    advanced.locator('input[value=rsrp]').uncheck()
    advanced.get_by_role('button',name='Применить выбор').click()
    expect(advanced.locator('.dm-res-card:visible h3').filter(has_text="Загрузка CPU")).to_contain_text('Загрузка CPU')
    expect(advanced.locator('.dm-res-card:visible h3')).to_have_count(5)
    expect(advanced.locator('.dm-res-card:visible')).not_to_have_count(0)
    assert 'cpu' in selected_stats and 'rsrp' not in selected_stats
    clean=advanced.get_by_role('button',name='Очистить временные файлы')
    clean.click()
    expect(clean).to_be_disabled()
    expect(advanced.locator('.dm-stat-head strong')).to_have_text('121 GB')
    # Маршрутизатор без модема и первый замер CPU без предыдущей точки.
    selected_stats=['volume','latency','signal','rsrp','sinr','temp','cpu']
    no_modem=True
    stats.reload()
    expect(advanced.locator('.dm-tiles section').filter(has_text='Задержка аплинков').locator('strong')).to_have_text('28,3 мс')
    expect(advanced.locator('.dm-stat-head [role=status]')).to_have_text('Фоновый сбор')
    expect(advanced.locator('.dm-tiles progress:visible')).to_have_count(1)
    expect(advanced.locator('.dm-res-card:visible').filter(has_text='Загрузка CPU').locator('.dm-key')).to_contain_text('Нет данных')
    no_modem=False
    stats.reload()
    expect(advanced.locator('.dm-tiles progress:visible')).to_have_count(4)
    expect(advanced.locator('.dm-stat-head [role=status]')).to_have_text('Фоновый сбор')
    advanced.locator('summary').click()
    advanced.get_by_role('button',name='По умолчанию',exact=True).click()
    advanced.get_by_role('button',name='Применить выбор').click()
    expect(advanced.locator('.dm-res-card:visible h3')).to_have_text(['Загрузка CPU','Температура CPU','Использовано RAM','Задержка аплинков'])
    assert set(selected_stats)=={'cpu','cputemp','ram','latency'}
    # Повторяем длинную паузу на мобильном экране и неполные данные о CPU.
    interrupted=True
    stats.reload()
    graphs=advanced.get_by_role('combobox',name='Период графиков')
    cpu=advanced.locator('.dm-res-card').filter(has_text='Загрузка CPU')
    ram=advanced.locator('.dm-res-card').filter(has_text='Использовано RAM')
    expect(cpu.locator('.dm-res-axis')).to_contain_text('−20 с')
    expect(ram.locator('path.dm-res-in').first).to_have_attribute('d','M0.00,20.00L200.00,19.00L400.00,18.00')
    expect(cpu.locator('.dm-sample-gap')).to_have_count(0)
    # Смена способа отрисовки не затрагивает сохранённые значения.
    assert 'history' not in methods
    graphs.select_option(label='За весь период')
    expect(cpu.locator('.dm-sample-gap')).to_have_count(2)
    expect(ram.locator('path.dm-isolated')).to_have_count(1)
    expect(advanced.locator('.dm-stat-controls small')).to_contain_text('Почасовых — 2')
    for card,kind in [('slate','line'),('mist','steps'),('paper','area'),('console','contrast'),('oled','theme'),('theme','theme')]:
        stats.evaluate('([w,c])=>Object.assign(document.documentElement.dataset,{dmWidgets:w,dmCharts:c})',[card,kind])
        graphs.select_option('recent')
        expect(cpu.locator('.dm-sample-gap')).to_have_count(0)
        shape=ram.locator('path.dm-res-in').first.get_attribute('d')
        assert ('H' in shape) == (kind=='steps'), (kind,shape)
        expect(ram.locator('linearGradient')).to_have_count(int(kind in ['area','theme']))
        graphs.select_option(label='За весь период')
        expect(cpu.locator('.dm-sample-gap')).to_have_count(2)
        expect(ram.locator('path.dm-isolated')).to_have_count(1)
        assert stats.evaluate('document.documentElement.scrollWidth <= innerWidth'), (card,kind)
    probe=ram.locator('.dm-probe')
    probe.click()
    expect(probe.locator('output')).to_contain_text('Нет замеров')
    probe.press('Home')
    expect(probe.locator('output')).to_contain_text('Среднее за час')
    probe.press('End')
    expect(probe.locator('output')).to_contain_text('82 %')
    graphs.select_option('recent')
    expect(cpu.locator('.dm-sample-gap')).to_have_count(0)
    for width in [320,390,1366]:
        stats.set_viewport_size(dict(width=width,height=890))
        assert stats.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        if os.getenv('DM_PREVIEW'):
            ram.screenshot(path=f'/tmp/resumed{width}.png')
    for value, label in [('60','1 мин'),('600','10 мин'),('1800','30 мин'),('3600','1 ч'),
                         ('86400','1 день'),('604800','1 неделя'),('month','1 месяц')]:
        graphs.select_option(value)
        expect(cpu.locator('.dm-res-axis span').first).to_have_text('−'+label)
        expect(cpu.locator('.dm-sample-gap')).to_have_count(0 if value in ('60','600','1800','3600') else 2)
        assert stats.evaluate('document.documentElement.scrollWidth <= innerWidth')
    clock_offset=90
    graphs.select_option('60')
    expect(advanced.get_by_text('Нет замеров за выбранный период.')).to_be_visible()
    expect(cpu.locator('path.dm-res-in')).to_have_attribute('d','')
    clock_offset=0
    graphs.select_option('recent')
    retention=advanced.get_by_role('spinbutton',name='Срок хранения статистики')
    unit=advanced.get_by_role('combobox',name='Единица срока хранения')
    save_time=advanced.get_by_role('button',name='Сохранить срок')
    expect(save_time).to_be_enabled()
    retention.fill('30')
    save_time.click()
    expect(save_time).to_be_enabled()
    assert retention_days==30
    stats.reload()
    expect(retention).to_have_value('30')
    unit.select_option('months')
    retention.fill('13')
    save_time.click()
    assert not retention.evaluate('el=>el.validity.valid') and retention_months==0
    retention.fill('12')
    save_time.click()
    expect(save_time).to_be_enabled()
    assert retention_months==12
    stats.reload()
    expect(retention).to_have_value('12')
    expect(unit).to_have_value('months')
    mode=advanced.get_by_role('combobox',name='Сбор статистики')
    mode.select_option('-1')
    expect(advanced.locator('.dm-stat-head [role=status]')).to_have_text('Сбор выключен')
    mode.select_option('10')
    expect(advanced.locator('.dm-stat-head [role=status]')).to_have_text('Фоновый сбор')
    assert interval==10 and 'sample' not in methods and retention_months==12
    stats.close()
    assert not errors, errors
    browser.close()
print('Проверены показания, смена интерфейса, пауза, период и мобильная вёрстка')
