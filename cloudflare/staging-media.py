"""Read the verified Drive snapshot from a private staging upload."""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import urllib.request
import zipfile

def unpack(source, root):
    files = {}
    with zipfile.ZipFile(source) as archive:
        for entry in archive.infolist():
            match = re.fullmatch(r'(?:uploads/)?((?:archive|avatars|items|locations|machinery|screensavers)/[\w.-]+)', entry.filename)
            if not match or entry.is_dir():
                continue
            name = match[1]
            if name in files or len(files) >= 120 or entry.file_size > 5242880:
                raise ValueError('Archivio inatteso')
            data = archive.read(entry)
            files[name] = hashlib.sha256(data).hexdigest()
            path = root / name
            path.parent.mkdir(exist_ok=True, parents=True)
            with path.open('xb') as out:
                out.write(data)
    manifest = ''.join(f'{files[k]}  ./{k}\n' for k in sorted(files))
    if hashlib.sha256(manifest.encode()).hexdigest() != 'f9aeb77bbef59b195ceea82ce12b88c35cf4fb042a59bd4c7adfd99fafc60416':
        raise ValueError('Archivio diverso dalla copia verificata')

if __name__ == '__main__':
    root = Path(sys.argv[1])
    cfg = json.loads(Path('wrangler.jsonc').read_text())
    base = 'https://api.cloudflare.com/client/v4/accounts/' + cfg['account_id'] + '/r2/buckets/pokelar/'
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            return None
    client = urllib.request.build_opener(NoRedirect)
    def get(path, limit=100000):
        req = urllib.request.Request(base + path, headers={'Authorization':'Bearer ' + os.environ['CLOUDFLARE_API_TOKEN']})
        with client.open(req, timeout=120) as response:
            data = response.read(limit + 1)
            if len(data) > limit:
                raise ValueError('Dimensione inattesa')
            return data
    if json.loads(get('domains/managed'))['result']['enabled'] is not False or any(
        item['enabled'] is not False for item in json.loads(get('domains/custom'))['result']['domains']):
        raise ValueError('Bucket non privato')
    if len(sys.argv)>2 and sys.argv[2]=='content':
        dump = get('objects/database-3.0.sql', 3000000)
        if hashlib.sha256(dump).hexdigest() != '753eb7dffed4d8559ed94cc161d3e3fb89439c7e49033114dd714c7730346112':
            raise ValueError('Dump diverso dalla copia verificata')
        (root / 'source.sql').write_bytes(dump)
    archive = root / 'uploads.zip'
    archive.write_bytes(get('objects/uploads.zip', 160000000))
    unpack(archive, root / 'uploads')
