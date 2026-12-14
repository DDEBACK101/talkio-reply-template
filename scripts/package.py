"""Create a Netlify build archive and a private, one-time activation file outside the project."""
from pathlib import Path
from hashlib import sha256
from secrets import token_urlsafe
from zipfile import ZipFile, ZIP_DEFLATED
import argparse, os

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
dest = parser.parse_args().output.resolve()
if dest == root or root in dest.parents:
    raise SystemExit('Choose an output folder outside the project.')
dest.mkdir(exist_ok=True, parents=True)
activation = dest / 'Talkio-Setup.key'
if not activation.exists():
    with os.fdopen(os.open(activation,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600),'w') as key:
        key.write(token_urlsafe(32))
raw = activation.read_bytes()
if len(raw)!=43:
    raise SystemExit('Invalid activation file')
digest=sha256(raw).hexdigest()
paths=['index.html','package.json','package-lock.json','netlify.toml','tsconfig.json',
       'tsconfig.node.json','tsconfig.app.json','vite.config.ts']
for pattern in ['netlify/functions/*.mts','server/*.ts','src/*.tsx','src/*.css','src/*.ts']:
    paths += [str(p.relative_to(root)) for p in sorted(root.glob(pattern))]
with ZipFile(dest/'Talkio-Team.zip','w',compression=ZIP_DEFLATED) as out:
    for path in paths:
        text = (root/path).read_text()
        if path=='netlify/functions/session.mts':
            text=text.replace("const deploymentDigest = ''",f"const deploymentDigest = '{digest}'")
            assert digest in text
        assert raw not in text.encode() and '.key' not in path
        out.writestr(path,text)
print('Netlify source package ready.',len(paths),'files. Activation file excluded.')
