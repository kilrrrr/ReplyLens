from pathlib import Path
import json,zipfile,struct
p=Path(__file__).resolve().parents[1]
pkg=p/'ReplyLens'
(p/'outputs').mkdir(exist_ok=True)
import demo  # Render the standalone demo from the same source.
m=json.loads((pkg/'manifest.json').read_text(encoding='utf-8'))
version=m['version']
dest=p/'outputs'/f'ReplyLens-{version}.zip'
store=p/'outputs'/f'ReplyLens-Store-{version}.zip'
assert (pkg/'privacy.html').exists()
assert m['manifest_version']==3 and m['permissions']==['storage']
paths=[m['action']['default_popup'],m['options_page'],*m['content_scripts'][0]['js'],*m['content_scripts'][0]['css'],*m['icons'].values()]
assert all((pkg/s).is_file() for s in paths)
for n,name in m['icons'].items():
    assert struct.unpack('>II',(pkg/name).read_bytes()[16:24])==(int(n),int(n))
allowed = set(paths) | {'manifest.json','rules.js','history.js','popup.js','ui.css','privacy.html'}
actual = {f.relative_to(pkg).as_posix() for f in pkg.rglob('*') if f.is_file()}
if actual != allowed:
    raise ValueError(f"Review package file list before publishing: {actual ^ allowed}")
with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for f in sorted(pkg.rglob('*')):
        if f.is_file(): z.write(f,f.relative_to(p).as_posix())
    z.writestr('README.txt',(p/'docs/guide.txt').read_text(encoding='utf-8').replace('\n','\r\n').encode('utf-8-sig'))
    for f in ['test_rules.cjs','launch.py','test_extension.py','test_ranking.py']:
        z.write(p/'tests'/f,'tests/'+f)
    z.write(p/'outputs'/f'ReplyLens-Demo-{version}.html','ReplyLens-Demo.html')
with zipfile.ZipFile(dest) as z:
    assert z.testzip() is None
    for f in pkg.rglob('*'):
        if f.is_file(): assert z.read(f.relative_to(p).as_posix()) == f.read_bytes()
    print(dest, dest.stat().st_size,'bytes',len(z.namelist()),'files, archive verified')
with zipfile.ZipFile(store,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for f in sorted(pkg.rglob('*')):
        if f.is_file(): z.write(f,f.relative_to(pkg).as_posix())
with zipfile.ZipFile(store) as z:
    assert z.testzip() is None and json.loads(z.read('manifest.json'))==m
    assert set(z.namelist()) == {f.relative_to(pkg).as_posix() for f in pkg.rglob('*') if f.is_file()}
    for name in z.namelist():
        assert z.read(name) == (pkg/name).read_bytes()
    print(store, store.stat().st_size,'bytes',len(z.namelist()),'files, archive verified')
