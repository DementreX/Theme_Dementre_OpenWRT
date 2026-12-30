"""Проверка фонового установщика с локальным макетом вместо стороннего кода."""
import fcntl
import sys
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
    '/usr/libexec/dementre-zapret latest', '/usr/libexec/dementre-zapret status', '/usr/libexec/dementre-zapret install'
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
    if len(sys.argv) > 1:
        firmware = Path(sys.argv[1]).resolve()
        launcher = f'{firmware}/lib/ld-musl-x86_64.so.1 --library-path {firmware}/lib:{firmware}/usr/lib'
        fake('jsonfilter', f'exec {launcher} {firmware}/usr/bin/jsonfilter "$@"')
        for app in ('sh', 'head', 'sed', 'grep', 'sha256sum'):
            fake(app, f'exec {launcher} {firmware}/bin/busybox {app} "$@"')
    else:
        fake('jsonfilter', '''exec python3 -c '
import json,sys
item = json.load(open(sys.argv[1]))[0]
for attr in sys.argv[2].split(".")[1:]:
    item = item[attr]
print(json.dumps(item) if type(item)==bool else item)
' "$2" "$4"''')
    rev = 'a' * 40

    def metadata(sha=rev, verified=True, author=131419324, message='v6.201'):
        (tmp/'meta').write_text(json.dumps([{'sha':sha, 'author':{'id':author}, 'commit':{
            'verification':{'verified':verified}, 'message':message}}]))

    fake('uclient-fetch', '''
        [ "$6" = "-O" ] || exit 1
        echo "$*" >> "$TEST_DIR/requests"
        [ "$TEST_FETCH" != offline ] || exit 1
        case "$8" in
            'https://api.github.com/repos/StressOzz/Zapret-Manager/commits?sha=main&path=ZapretManager_LuCI.sh&per_page=1')
                cp "$TEST_DIR/meta" "$7" ;;
            '--header=Accept: application/vnd.github.raw+json')
                [ "$9" = "https://api.github.com/repos/StressOzz/Zapret-Manager/contents/ZapretManager_LuCI.sh?ref=$TEST_REV" ] || exit 1
                cp "$TEST_DIR/fixture" "$7" ;;
            "https://raw.githubusercontent.com/StressOzz/Zapret-Manager/$TEST_REV/ZapretManager_LuCI.sh")
                case "$TEST_FETCH" in
                    corrupt) echo bad > "$7" ;;
                    race) touch "$TEST_DIR/dashboard"; cp "$TEST_DIR/fixture" "$7" ;;
                    *) cp "$TEST_DIR/fixture" "$7" ;;
                esac ;;
            *) exit 1 ;;
        esac
    ''')
    fake('fixture', '''# Mock
# Version: 6.201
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
        echo 'ZM_VERSION="6.201"' > backend
        echo ok > plugin
        chmod 755 backend plugin
    ''')
    helper = fake('helper', source)
    env = dict(os.environ, PATH=folder + ':' + os.environ['PATH'], TEST_DIR=folder, TEST_REV=rev)

    def request(*args, **changes):
        result = subprocess.check_output(['sh', helper, *args], env={**env, **changes}, timeout=4)
        return json.loads(result)

    def invoke(*args, **changes):
        return request(*args, **changes)['status']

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
    assert not (tmp/'requests').exists()
    assert invoke('latest', 'https://example.org') == 'invalid'
    assert invoke('latest', TEST_FETCH='offline') == 'network'
    for invalid in [dict(sha='../main'), dict(verified=False), dict(author=42)]:
        metadata(**invalid)
        assert invoke('latest') == 'unverified'
    metadata()
    assert request('latest') == dict(status='available', version='6.201', revision=rev)
    assert not list(tmp.glob('job.*'))
    metadata(sha='b'*40)
    assert invoke('install') == 'running'
    wait_for('changed')
    metadata(message='v6.202')
    assert invoke('install') == 'running'
    wait_for('unverified')
    metadata()
    assert invoke('install', TEST_FETCH='race') == 'running'
    wait_for('existing')
    (tmp/'dashboard').unlink()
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
    assert invoke('latest') == 'available'
    assert invoke('install') == 'running'
    assert invoke('install') == 'running'
    wait_for('installed')
    # При наличии файлов и несовпадении версии проверка ready тоже проходит.
    (tmp/'state').write_text('incomplete\n')
    assert invoke('status') == 'incomplete'
    (tmp/'state').write_text('installed\n')
    before = (tmp/'requests').read_bytes()
    assert invoke('install') == 'installed'
    assert invoke('latest') == 'installed'
    assert (tmp / 'runs').read_text() == 'start\nstart\n'
    (tmp / 'menu').unlink()
    assert invoke('install') == 'existing'
    assert invoke('latest') == 'existing'
    assert (tmp/'requests').read_bytes() == before
    print('Проверки установки Zapret Manager пройдены')
