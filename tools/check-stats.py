"""Изолированная проверка статистики на ucode из целевой прошивки."""
from pathlib import Path
import tempfile, subprocess, json, os, sys, time, shlex

root = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp)
    script = Path('root/usr/libexec/dementre-stats.uc').read_text()
    script = script.replace('/var/run/', tmp+'/ram-').replace('ram-dementre-modem','dementre-modem')
    for prefix in ('/sys/class/net/', '/etc/', '/usr/bin/'):
        script = script.replace(prefix, tmp+'/')
    script = script.replace('/proc/sys/kernel/random/boot_id',tmp+'/boot')
    script=script.replace('/usr/libexec/dementre-monitor',tmp+'/monitor')
    script=script.replace('/proc/meminfo',str(path/'memory'))
    def memory(available):
        (path/'memory').write_text(f'MemTotal: 1000 kB\nMemFree: 12 kB\nMemAvailable: {available} kB\n')
    def storage(tmp_free,disk_free):
        df=path/'df'
        df.write_text(f'#!/bin/sh\ncase "$2" in /tmp) free={tmp_free};; *) free={disk_free};; esac\necho "fs 1000 800 $free 80% $2"\n')
        df.chmod(0o755)
    memory(320)
    storage(200,200)
    sensor=path/'monitor'
    sensor.write_text('#!/bin/sh\necho "91000 Wi-Fi"\necho "65000 soc-thermal"\necho "59000 cpu-thermal"\n')
    sensor.chmod(0o755)
    (path/'test').write_text(script)
    (path/'boot').write_text('abc')
    (path/'dementre-modem.json').write_text(json.dumps(dict(time=int(time.time()),temp=51)))
    routes = [dict(up=True,l3_device=dev,route=[dict(mask=0,target='0.0.0.0',metric=i)])
              for i,dev in enumerate(['wan','wwan'])]
    for name,value in [('ping','time=59 ms'),('ubus',json.dumps(dict(interface=routes))),
                      ('mmcli','/Modem/0\nmodem.signal.lte.rsrp : -84\nmodem.signal.lte.snr : 7\nmodem.generic.signal-quality.value : 65')]:
        (path/name).write_text('#!/bin/sh\necho '+shlex.quote(value)+'\n')
        (path/name).chmod(0o755)
    net = path/'wan/statistics'
    net.mkdir(parents=True)
    (net/'rx_bytes').write_text('100')
    (net/'tx_bytes').write_text('300')
    def call(method, **params):
        return json.loads(subprocess.check_output([root/'lib/ld-musl-x86_64.so.1','--library-path',
            f'{root}/lib:{root}/usr/lib',root/'usr/bin/ucode','-L',str(root/'usr/lib/ucode/*.so'),
            '-lfs',path/'test',method],input=json.dumps(params).encode(),env=dict(os.environ,PATH=tmp+':'+os.environ['PATH'])))
    initial=call('read')
    assert initial['seconds']==10 and initial['days']==1 and initial['enabled']==['cpu','cputemp','ram','latency']
    row=call('sample')['stats']['rows'][0]
    assert row['cputemp']==59 and row['latency']==59 and 'ram' in row and 'signal' not in row
    call('reset')
    call('configure',seconds='-1',keep=False,metrics='volume,latency,signal,rsrp,sinr,temp')
    assert not call('sample')['stats']['rows']
    assert call('configure',seconds='60',keep=True)['keep']
    row=call('sample')['stats']['rows'][0]
    assert [row[k] for k in ('dev','other','latency','secondary','signal','rsrp','sinr','temp')]==['wan','wwan',59,59,65,-84,7,51],row
    live=path/'ram-dementre-stats.json'
    data=json.loads(live.read_text())
    data['rows'][0]['t']-=60
    live.write_text(json.dumps(data))
    (net/'tx_bytes').write_text('522')
    assert call('sample')['stats']['tx']==222
    call('configure',seconds='300',keep=True)
    live.unlink()
    assert call('read')['stats']['tx']==222
    assert call('reset')['stats']['rows']==[]
    assert not call('configure',seconds='-1',keep=False)['keep']
    print('Проверены аплинки, данные модема, трафик, сохранение и сброс')
    all_keys='volume latency signal rsrp sinr temp cpu cputemp heat load load5 load15 uptime processes threads services ram available cached swap flash tmp connections fill dhcp wifi radios clientspeed down up packets errors drops lanrx lantx loss'.split()
    call('configure',seconds='60',keep=False,metrics=','.join(all_keys))
    data=call('sample')
    assert {'ram','load','uptime'} <= set(data['stats']['rows'][0])
    assert len(data['enabled'])==len(all_keys)
    call('configure',seconds='60',keep=False,metrics='load,ram')
    assert set(call('prune')['stats']['rows'][0])=={'load','ram','t','step'}
    call('reset')
    data=call('sample')
    assert set(data['stats']['rows'][0])=={'load','ram','t','step'}
    new=path/'ram-dementre-stats.json.new'
    new.write_text('abc')
    assert call('read')['trash']==3
    assert call('clean')['trash']==0 and not new.exists() and live.exists()
    # Режим старых установок и жёсткий предел срока на стороне роутера.
    (path/'dementre-period').write_text('0')
    assert call('read')['seconds']==10
    for invalid in [dict(days='366'),dict(days='0'),dict(months='13'),dict(months='-1'),
                    dict(days='2',months='3'),dict(months='2.5'),dict(days='1m')]:
        try:
            call('configure',seconds='10',keep=False,**invalid)
            raise AssertionError(invalid)
        except subprocess.CalledProcessError:
            pass
    assert call('configure',seconds='10',keep=False,days='365')['days']==365
    assert call('configure',seconds='10',keep=False,days='0',months='12')['months']==12
    assert call('read')['months']==12 and (path/'dementre-retention').read_text()=='12m'
    assert call('configure',seconds='10',keep=False)['months']==12
    # Последнее число месяца, високосный февраль и переход через Новый год.
    import calendar, datetime
    def unix(date):
        return calendar.timegm(datetime.datetime.fromisoformat(date+'T12:15:00').timetuple())
    for date,months,limit in [('2024-03-31',1,'2024-02-29'),('2025-03-31',1,'2025-02-28'),
                              ('2024-02-29',12,'2023-02-28'),('2026-01-15',1,'2025-12-15')]:
        (path/'test').write_text(script.replace('let now=time()',f'let now={unix(date)}'))
        live.write_text(json.dumps(dict(rows=[dict(t=unix(limit)+n,ram=20) for n in (-1,0,1)],rx=77,tx=88)))
        response=call('configure',seconds='10',keep=False,months=str(months),days='0')
        assert [r['t'] for r in response['stats']['rows']]==[unix(limit),unix(limit)+1],response
        assert response['stats']['rx']==77
    (path/'test').write_text(script)
    first=(int(time.time())//86400-80)*86400
    hours=[dict(t=first+3600*i,step=3600,ram=i) for i in range(48)]
    hours[0]['cpu']=2
    live.write_text(json.dumps(dict(rows=[],hours=hours)))
    call('configure',seconds='10',keep=False,months='12')
    daily=call('history',before=str(int(time.time())))['hours']
    assert len(daily)==2 and daily[0]['step']==86400 and daily[0]['cpu']==2
    assert daily[0]['ram']==11.5 and daily[1]['ram']==35.5
    assert call('configure',seconds='10',keep=True,days='30')['days']==30
    now=int(time.time())
    def inject(rows, **kwargs):
        live.write_text(json.dumps(dict(rows=rows,**kwargs)))
    start=now//3600*3600-7200
    inject([dict(t=start+i*10,ram=50+i,step=10) for i in range(240)])
    data=call('sample')['stats']
    assert len(data['rows'])==240 and data['hours'][0]['ram']==50
    state=json.loads(live.read_text())
    state['rows'][-1]['t']-=10
    state['rows'][0]['cpu']=12
    live.write_text(json.dumps(state))
    points=call('sample')['stats']['hours']
    assert len(points)==1 and points[0]['ram']==50.5 and points[0]['cpu']==12, points
    assert 'cpu' not in call('prune')['stats']['hours'][0]
    inject([dict(t=now-d*86400,ram=80) for d in (31,20,2,0)],hours=[dict(t=now-32*86400,step=3600,ram=10)])
    assert len(call('read')['stats']['rows'])==3
    assert not call('read')['stats']['hours']
    assert len(call('configure',seconds='60',keep=True,days='1')['stats']['rows'])==1
    assert len(json.loads(live.read_text())['rows'])==1
    disk=path/'dementre-stats.json'
    assert len(json.loads(disk.read_text())['rows'])==1
    # Не удаляем чужие журналы, а на границе ровно 10% ОЗУ или 5% диска сбор работает.
    unrelated=path/'system.log'
    unrelated.write_text('Запись')
    memory(100)
    storage(50,50)
    assert not call('reset')['pressure']
    assert call('sample')['stats']['rows']
    memory(99)
    data=call('sample')
    assert data['pressure']=='ram' and data['keep'] and not data['stats']['rows'],data
    assert not json.loads(disk.read_text()).get('rows')
    memory(150)
    assert call('sample')['stats']['rows']
    storage(50,49)
    data=call('sample')
    assert data['pressure']=='disk' and data['stats']['rows'],data
    assert not json.loads(disk.read_text()).get('rows')
    storage(49,50)
    data=call('sample')
    assert data['pressure']=='tmp' and not data['stats']['rows'],data
    storage(100,100)
    assert call('sample')['stats']['rows']
    assert unrelated.read_text()=='Запись'
    print('Проверены сроки хранения, усреднение, очистка и возобновление сбора')
    # Полная история с данными по всем показателям загружается частями.
    call('configure',seconds='10',keep=False,days='30',metrics=','.join(all_keys))
    full=dict.fromkeys(all_keys,80.24)
    full.update(dev="pppoe-internet", other="wan2",secondary=82.16)
    inject([dict(full,t=now-i*10,step=10) for i in range(239,-1,-1)],
           hours=[dict(full,t=now-3600*i,step=3600,first=now-3600*i-3590) for i in range(740,0,-1)])
    body=call('read')
    assert len(json.dumps(body))<240*1024
    hours=body['stats']['hours']
    assert len(hours)==1 and body['stats']['hourCount']==719
    while len(hours)<body['stats']['hourCount']:
        chunk=call('history',before=str(hours[0]['t']))['hours']
        assert 0<len(chunk)<=180 and chunk[-1]['t']<hours[0]['t']
        hours=chunk+hours
    assert len({point['t'] for point in hours})==719
    call('configure',seconds='10',keep=False,days='1',metrics='ram,load')
    call('reset')
    # Проверяем команду procd и два настоящих фоновых замера без страницы LuCI.
    init=Path('root/etc/init.d/dementre-stats').read_text().replace('/etc/dementre-period',tmp+'/dementre-period').replace('/var/run/dementre-stats.json',str(live)).replace('/etc/dementre-stats.json',str(disk))
    runner=f'{root}/lib/ld-musl-x86_64.so.1 --library-path {root}/lib:{root}/usr/lib'
    def tool(name,cmd):
        file=path/name
        file.write_text('#!/bin/sh\nexec '+cmd+' "$@"\n')
        file.chmod(0o755)
    tool('ash',f'{runner} {root}/bin/busybox ash')
    tool('flock',f'{runner} {root}/bin/busybox flock')
    tool('ucode',f"{runner} {root}/usr/bin/ucode -L '{root}/usr/lib/ucode/*.so'")
    env=dict(os.environ,PATH=tmp+':'+os.environ['PATH'])
    def init_command():
        return subprocess.check_output(['ash','-c',init+"""
procd_open_instance() { :; }
procd_close_instance() { :; }
procd_set_param() { if [ "$1" = command ]; then shift; echo "$@"; fi; }
start_service
"""],text=True,env=env).strip()
    for period,cmd in [('0','worker 10'),('60','worker 60'),('300','worker 300'),('-1','expire')]:
        (path/'dementre-period').write_text(period)
        assert init_command()=='/usr/libexec/rpcd/dementre.stats '+cmd
    (path/'dementre-period').unlink()
    assert init_command().endswith('worker 10')
    worker=path/'worker'
    source=Path('root/usr/libexec/rpcd/dementre.stats').read_text().replace('/var/lock/',tmp+'/').replace('/usr/libexec/dementre-stats.uc',str(path/'test'))
    worker.write_text(source.replace('#!/bin/sh','#!'+tmp+'/ash'))
    worker.chmod(0o755)
    assert 'sample' not in json.loads(subprocess.check_output([worker,'list'],env=env))
    call('reset')
    # Локальная оболочка запускает ash целевой прошивки и её ucode.
    import signal
    proc=subprocess.Popen([worker,'worker','10'],env=env,start_new_session=True)
    try:
        until=time.monotonic()+15
        while time.monotonic()<until:
            rows=json.loads(live.read_text())['rows']
            if len(rows)>=2: break
            time.sleep(.2)
        assert len(rows)==2 and 9<=rows[1]['t']-rows[0]['t']<=12,rows
    finally:
        if proc.poll() is None: os.killpg(proc.pid,signal.SIGTERM)
        proc.wait()
    assert call('configure',seconds='-1',keep=False)['seconds']==-1
    inject([dict(t=now-2*86400,ram=30)])
    subprocess.run([worker,'expire'],env=env,check=True,timeout=3)
    assert not json.loads(live.read_text())['rows']
    print('Проверены фоновый сбор без браузера, интервалы и очистка после отключения')
