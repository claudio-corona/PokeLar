"""R05.2 immutable dossier data, offline only. No imports into DB."""
import hashlib
import json
import runpy
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'database/seeds/activities'
pin=json.loads((root/'source.json').read_text(encoding='utf-8'))
for name,expected in pin['sha256'].items():
    assert hashlib.sha256((root/name).read_bytes()).hexdigest()==expected, name
runpy.run_path(str(root/'verify_data.py'),run_name='__main__')
print('R05.2 source SHA256 and original static validator PASS; no item seed or runtime activation',flush=True)
