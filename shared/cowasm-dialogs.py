"""Include installed dialogs omitted by the 26.04.7.1 Emscripten file list."""
import json
from pathlib import Path

root = Path('engine/instdir')
data = Path('browser/dist/soffice.data')
metadata = data.with_suffix('.data.js.metadata')
index = json.loads(metadata.read_bytes())
if data.stat().st_size != index['remote_package_size']:
    raise ValueError('Invalid COWASM data size')
names = {entry['filename'] for entry in index['files']}
for dialog in ('modules/simpress/ui/notespanel.ui', 'svx/ui/notebookbarshapeline.ui', 'svx/ui/notebookbarpictureline.ui',
               'svx/ui/themeselectorpanel.ui', 'modules/scalc/ui/sheetviewbox.ui'):
    path = 'share/config/soffice.cfg/' + dialog
    name = '/instdir/' + path
    if name in names:
        continue
    content = (root / path).read_bytes()
    start = index['remote_package_size']
    with data.open('ab') as stream:
        stream.write(content)
    index['remote_package_size'] += len(content)
    index['files'].append(dict(filename=name, start=start, end=start + len(content)))
metadata.write_text(json.dumps(index))
