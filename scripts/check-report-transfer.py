"""Validate the published bundle without touching documents or launching the app."""
import ast, hashlib, json, subprocess
from pathlib import Path

root = Path(__file__).resolve().parent.parent / 'report-transfer'
release = json.loads((root / 'release.json').read_text(encoding='utf-8'))
for name, expected in release['files'].items():
    path = (root / name).resolve()
    if not path.is_relative_to(root.resolve()):
        raise SystemExit('Invalid release path: ' + name)
    if hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise SystemExit('Release hash mismatch: ' + name)
    if path.suffix == '.js':
        subprocess.run(['node', '--check', str(path)], check=True, capture_output=True)
    if path.suffix == '.py':
        ast.parse(path.read_text(encoding='utf-8'))
template = (root / 'browser/service-worker.js').read_text(encoding='utf-8')
if (root / 'sw.js').read_text(encoding='utf-8') != template.replace('__REPORT_TRANSFER_RELEASE__', release['release']):
    raise SystemExit('Service worker does not match the release')
print('PASS release integrity and JS/Python syntax:', release['release'])
