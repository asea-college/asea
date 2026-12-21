"""Browser adapter. All import/export code lives in the shared document_formats module."""
import base64, json, sys, types
from pathlib import Path

sys.path.insert(0, '/home/pyodide/vendor')
# Native code's verified Windows wheel loader is replaced by the pinned WASM
# package loader in formats-worker.js. The conversion implementation is unchanged.
loader = types.ModuleType('format_deps')
loader.load = lambda: None
sys.modules['format_deps'] = loader
from document_formats import FormatService

service = FormatService('/home/pyodide/documents')

def request(raw):
    value = json.loads(raw)
    if value['command'] == 'import':
        result = service.import_file(value['data'])
    elif value['command'] == 'export':
        result = service.export_file(value['data'])
        path, _ = service.artifacts[result['id']]
        result['data'] = base64.b64encode(path.read_bytes()).decode('ascii')
    else:
        raise ValueError('지원하지 않는 변환 요청입니다.')
    return json.dumps(result, ensure_ascii=False)
