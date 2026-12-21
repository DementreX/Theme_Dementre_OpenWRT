"""Проверка общей раскладки на копии настроек с UCI из прошивки."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp)
    config = path / 'dementre'
    config.write_bytes(Path('root/etc/config/dementre').read_bytes())
    source = Path('root/usr/libexec/rpcd/dementre.layout').read_text()
    runner = f"{root}/lib/ld-musl-x86_64.so.1 --library-path {root}/lib:{root}/usr/lib"
    script = path / 'test'
    script.write_text(source.replace('/etc/config', tmp).replace('/var/lock/', tmp + '/')
                      .replace('\nucode ', f"\n{runner} {root}/usr/bin/ucode -L '{root}/usr/lib/ucode/*.so' "))

    def call(method, widgets='', valid=True):
        result = subprocess.run(['sh', script, 'call', method], text=True,
                                input=json.dumps({'widgets': widgets}), stdout=subprocess.PIPE)
        assert (result.returncode == 0) == valid, (method, widgets, result)
        if valid:
            return json.loads(result.stdout)['widgets']

    assert call('get') == ''
    for value in ('cpu,ram,ring-flash', 'none'):
        assert call('save', value) == value
        for invalid in ('fake', 'cpu,cpu', ''):
            call('save', invalid, False)
        assert call('get') == value
    print('Проверено сохранение общей раскладки через UCI')
