"""Проверка фонового установщика с локальным макетом вместо стороннего кода."""
import fcntl
import hashlib
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'root/usr/libexec/dementre-zapret'
ACL = json.loads((ROOT / 'root/usr/share/rpcd/acl.d/luci-theme-dementre.json').read_text())
assert set(ACL['luci-theme-dementre-zapret']['write']['file']) == {
    '/usr/libexec/dementre-zapret status', '/usr/libexec/dementre-zapret install'
}

with tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder)
    source = SCRIPT.read_text()
    for key in ('menu', 'plugin', 'backend', 'dashboard', 'web', 'state'):
        old = next(line for line in source.splitlines() if line.startswith(key + '='))
        source = source.replace(old, key + '=' + str(tmp / key))
    source = source.replace('/var/lock/', folder + '/').replace('/tmp/dementre-zm.', folder + '/job.')
    source = source.replace('setsid /bin/sh ', 'setsid sh ')
    source = source.replace('free_kb /tmp', 'free_kb ' + folder)
    source = source.replace('free_kb /)', 'free_kb ' + folder + ')')

    def fake(name, body):
        path = tmp / name
        path.write_text('#!/bin/sh\n' + body + '\n')
        path.chmod(0o755)
        return path

    fake('uci', 'exit 1')
    fake('ubus', 'echo zapret-manager')
    fake('df', 'echo x; echo "disk 100000 12000 ${TEST_FREE:-88000} 12% /"')
    fake('uclient-fetch', '''
        [ "$4" = "-O" ] || exit 1
        case "$TEST_FETCH" in
            offline) exit 1 ;;
            corrupt) echo bad > "$5" ;;
            *) cp "$TEST_DIR/fixture" "$5" ;;
        esac
    ''')
    fixture = fake('fixture', '''
        set -e
        cd "$TEST_DIR"
        [ "$1" = flash ]
        [ "$ZM_NO_STATS" = 1 ]
        grep -qx 'on=0' web
        echo start >> runs
        sleep 0.3
        [ "$TEST_FETCH" != fail ] || exit 1
        echo ok > menu
        echo ok > dashboard
        echo ok > backend
        echo ok > plugin
        chmod 755 backend plugin
    ''')
    pin = next(line for line in source.splitlines() if line.startswith('digest='))
    source = source.replace(pin, 'digest=' + hashlib.sha256(fixture.read_bytes()).hexdigest())
    helper = fake('helper', source)
    env = dict(os.environ, PATH=folder + ':' + os.environ['PATH'], TEST_DIR=folder)

    def invoke(*args, **changes):
        result = subprocess.check_output(['sh', helper, *args], env={**env, **changes}, timeout=4)
        return json.loads(result)['status']

    def wait_for(expected):
        for _ in range(100):
            time.sleep(.04)
            state = invoke('status')
            if state != 'running':
                assert state == expected, (state, expected)
                assert not list(tmp.glob('job.*'))
                return
        raise AssertionError('Установка не завершилась')

    assert invoke('install', 'other') == 'invalid'
    assert invoke('status') == 'absent'
    with (tmp / 'dementre-update.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        assert invoke('install') == 'busy'
    assert invoke('install', TEST_FREE='100') == 'running'
    wait_for('space')
    for scenario, expected in [('offline', 'network'), ('corrupt', 'checksum')]:
        assert invoke('install', TEST_FETCH=scenario) == 'running'
        wait_for(expected)
    assert not (tmp / 'runs').exists()
    (tmp / 'web').write_text('on=1\n')
    assert invoke('install') == 'running'
    wait_for('conflict')
    assert (tmp / 'web').read_text() == 'on=1\n'
    (tmp / 'web').unlink()
    assert invoke('install', TEST_FETCH='fail') == 'running'
    wait_for('failed')
    assert invoke('install') == 'running'
    assert invoke('install') == 'running'
    wait_for('installed')
    assert invoke('install') == 'installed'
    assert (tmp / 'runs').read_text() == 'start\nstart\n'
    (tmp / 'menu').unlink()
    assert invoke('install') == 'existing'
    print('Проверки установки Zapret Manager пройдены')
