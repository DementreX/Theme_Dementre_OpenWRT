"""Проверка передачи общей раскладки из шаблона LuCI в атрибут меню."""
import json
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path


class MenuParser(HTMLParser):
    def handle_starttag(self, tag, attrs):
        if tag == 'nav':
            self.menu = dict(attrs)['data-menu']


root = Path(__file__).resolve().parents[1]
header = (root / 'ucode/template/themes/dementre/header.ut').read_text()
attribute = re.search(r'data-menu="{{[^}]+}}"', header).group()
layout = {'version': 2, 'hidden': ['admin/system/package-manager', 'admin/network'],
          'pins': ['dns', 'zapret-manager']}
template = """{% import { entityencode } from 'html';
const theme = { sidebar_menu: sprintf('%J', """ + json.dumps(layout) + """) }; %}
<nav """ + attribute + """></nav>"""
command = sys.argv[1:] or ['ucode']
html = subprocess.check_output([*command, '-T', '-'], input=template, text=True)
parser = MenuParser()
parser.feed(html)
assert json.loads(parser.menu) == layout
print('Список скрытых пунктов и закреплённых служб передаётся в HTML без потерь')

# Берём код и атрибуты из шаблона, как на обычной странице без формы настроек.
decl = header[header.index('const desktopMenu'):header.index('const mode =')]
attrs = re.findall(r'data-dm-menu(?:-mobile)?="{{[^}]+}}"', header)
template = '{% ' + decl + ' %}<body ' + ' '.join(attrs) + '>'
for desktop, mobile, expected in [
    (None, None, ('side','side')), ('top', None, ('top','top')),
    ('side', 'top', ('side','top')), ('top', 'side', ('top','side')),
    ('top', 'bad', ('top','top')), ('bad', 'bad', ('side','side')),
]:
    args = {'signedIn':True, 'theme':{'menu_position':desktop, 'menu_position_mobile':mobile}}
    html = subprocess.check_output([*command, '-D', json.dumps(args), '-T', '-'], input=template, text=True)
    assert html == '<body data-dm-menu="%s" data-dm-menu-mobile="%s">' % expected, html
print('Проверено расположение меню для ПК и телефона, включая старые настройки')
