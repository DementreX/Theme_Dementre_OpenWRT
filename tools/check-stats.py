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
    assert initial['seconds']==0 and initial['enabled']==['cpu','cputemp','ram','latency']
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
    assert set(call('prune')['stats']['rows'][0])=={'load','ram','t'}
    call('reset')
    data=call('sample')
    assert set(data['stats']['rows'][0])=={'load','ram','t'}
    new=path/'ram-dementre-stats.json.new'
    new.write_text('abc')
    assert call('read')['trash']==3
    assert call('clean')['trash']==0 and not new.exists() and live.exists()
