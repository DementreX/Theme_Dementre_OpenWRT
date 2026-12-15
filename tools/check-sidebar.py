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
