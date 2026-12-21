"""Publish the F2+T sources, without copying any user documents or settings.

Usage: python scripts/sync-report-transfer.py --source C:/path/to/AHK
       python scripts/sync-report-transfer.py --source C:/path/to/AHK --check
"""
from __future__ import annotations
import argparse, hashlib, json, re, shutil, subprocess, time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
DEST = REPO / 'report-transfer'
ASSETS = (
    'table_editor.js table_codec.js document_codec.js document_rich.js '
    'editor_shell.js editor_shell.css editor_pages.js editor_document_io.js '
    'editor_document.css editor_library.js editor_workspace.js editor_chrome.css '
    'memo_board.js controls.js controls.css document_example.md office_clipboard.js'
).split()
PYTHON = ('document_formats.py',)
WHEELS = ('python_docx-1.2.0-py3-none-any.whl', 'python_hwpx-6.12.0-py3-none-any.whl')

def digest(data):
    return hashlib.sha256(data).hexdigest()

def source_files(source):
    for name in ASSETS:
        yield name, source / 'shared' / name
    for name in PYTHON:
        yield 'browser/python/' + name, source / 'shared/py' / name
    for name in WHEELS:
        yield 'browser/vendor/' + name, source / 'shared/py/vendor' / name
    yield 'Pretendard-Regular.ttf', source / 'fonts/Pretendard-Regular.ttf'

def sync(source, check=False):
    changed = []
    backend=(source/'shared/py/table_editor.py').read_text(encoding='utf-8-sig')
    build_match=re.search(r"editorBuild=['\"]([^'\"]+)",backend)
    build=build_match[1] if build_match else 'v292'
    version=int(re.search(r'\d+',build)[0])
    for relative, path in source_files(source):
        data = path.read_bytes()
        if path.suffix in ('.js', '.css', '.py', '.md'):
            data = data.decode('utf-8-sig').replace('\r\n', '\n').encode('utf-8')
        if relative == 'controls.css':
            data = data.replace(b"url('../Pretendard-Regular.ttf')", b"url('Pretendard-Regular.ttf')")
        target = DEST / relative
        if not target.is_file() or target.read_bytes() != data:
            changed.append(relative)
            if not check:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
    html = (source / 'shared/table_editor.html').read_text(encoding='utf-8-sig')
    html = html.replace('<title>', '<script src="browser/runtime.js"></script><title>', 1)
    html = html.replace('</title>', '</title><link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="app-icon.svg">', 1)
    html = html.replace('width=device-width,initial-scale=1', 'width=device-width,initial-scale=1,viewport-fit=cover')
    html = html.replace('</title>', '</title><meta name="theme-color" content="#285d9b"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default"><link rel="apple-touch-icon" href="app-icon-192.png">', 1)
    html = html.replace('</html>', '<link rel="stylesheet" href="browser/mobile.css"><script defer src="browser/mobile.js"></script><script defer src="browser/install.js"></script></html>')
    index = DEST / 'index.html'
    if not index.exists() or index.read_text(encoding='utf-8') != html:
        changed.append('index.html')
        if not check:
            index.write_text(html, encoding='utf-8', newline='\n')
    # Theme is a build default, never a copy of the user's local preferences.
    theme = json.loads((source / 'shared/py/theme_defaults.json').read_text(encoding='utf-8-sig'))
    theme.update(editorBuild=build, version=version, fontFamily='Pretendard')
    for name, value in {
        'theme.js': 'window.UI289_THEME=' + json.dumps(theme, ensure_ascii=False) + ';if(window.applyUI289Theme)window.applyUI289Theme(window.UI289_THEME);',
        'theme.css': ':root{' + ''.join('--ui-' + k + ':' + ('#' + v.lstrip('#') if isinstance(v,str) and re.fullmatch('[0-9a-fA-F]{6}', v.lstrip('#')) else str(v) + ('pt' if k=='fontSize' else 'px') if isinstance(v,int) else str(v)) + ';' for k,v in theme.items()) + '}',
    }.items():
        target = DEST / name
        if not target.exists() or target.read_text(encoding='utf-8') != value:
            changed.append(name)
            if not check:
                target.write_text(value, encoding='utf-8')
    if check:
        if changed:
            raise SystemExit('Shared source drift: ' + ', '.join(changed))
        return []
    # GitHub serves Git blobs, not Windows checkout CRLF bytes. Normalize every
    # text asset (including legacy adapters) before building integrity hashes.
    for path in DEST.rglob('*'):
        if path.is_file() and path.suffix in ('.js','.css','.html','.json','.md','.webmanifest','.svg','.txt','.py'):
            data=path.read_bytes()
            normalized=data.decode('utf-8-sig').replace('\r\n','\n').encode('utf-8')
            if normalized!=data:
                path.write_bytes(normalized)
    files = {p.relative_to(DEST).as_posix(): digest(p.read_bytes()) for p in sorted(DEST.rglob('*'))
             if p.is_file() and p.name not in ('release.json', 'sw.js') and 'tests' not in p.relative_to(DEST).parts}
    release = digest(json.dumps(files, sort_keys=True).encode())[:16]
    (DEST / 'release.json').write_text(json.dumps({'release': release, 'editorBuild':build, 'files':files}, indent=2), encoding='utf-8', newline='\n')
    template=(DEST / 'browser/service-worker.js').read_text(encoding='utf-8')
    (DEST / 'sw.js').write_text(template.replace('__REPORT_TRANSFER_RELEASE__', release),encoding='utf-8',newline='\n')
    if changed:
        print('Updated shared editor:', ', '.join(changed))
    return changed

def publish(branch, source):
    """Only tested editor assets may be published; never include other staged work."""
    def git(*args, check=True):
        return subprocess.run(['git', '-C', str(REPO), *args], check=check, capture_output=True, text=True, encoding='utf-8')
    actual = git('branch', '--show-current').stdout.strip()
    if actual != branch:
        raise RuntimeError('Publish paused: expected branch ' + branch + ', found ' + actual)
    remote = git('remote', 'get-url', 'origin').stdout.strip().removesuffix('.git')
    if remote != 'https://github.com/asea-college/asea':
        raise RuntimeError('Publish paused: unexpected repository')
    if git('diff', '--quiet', 'HEAD', '--', 'report-transfer', check=False).returncode == 0:
        if int(git('rev-list','--count','@{upstream}..HEAD').stdout.strip()):
            git('push','origin','HEAD:'+branch)
        return
    if git('diff', '--cached', '--quiet', check=False).returncode:
        raise RuntimeError('Publish paused: unrelated staged changes exist')
    subprocess.run([__import__('sys').executable, str(REPO/'scripts/check-report-transfer.py')], check=True, cwd=REPO)
    runner = shutil.which('npm.cmd') or shutil.which('npm')
    if not runner:
        raise RuntimeError('Node/npm is required for pre-publish checks')
    npm_cli=Path(runner).parent/'node_modules/npm/bin/npm-cli.js'
    command=[shutil.which('node'),str(npm_cli)] if npm_cli.is_file() else [runner]
    subprocess.run([*command, 'run', 'test:report-transfer'], check=True, cwd=REPO)
    try:
        sync(source, check=True)  # Recheck edits made while the tests were running.
    except SystemExit as error:
        raise RuntimeError('Sources changed during validation; retrying the next snapshot') from error
    release=json.loads((DEST/'release.json').read_text(encoding='utf-8'))['release']
    git('add', '--', 'report-transfer')
    git('commit', '-m', 'Sync tested F2+T editor ' + release)
    git('push', 'origin', 'HEAD:' + branch)
    print('Published tested editor release:', release, flush=True)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path)
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--watch', action='store_true')
    parser.add_argument('--publish-branch', help='Opt in to publishing tested code to this existing branch')
    args = parser.parse_args()
    source = args.source.resolve()
    last_pull = 0
    while True:
        try:
            if args.publish_branch:
                # Update only this dedicated checkout, and never discard local work.
                clean=subprocess.run(['git','-C',str(REPO),'status','--porcelain'],capture_output=True,text=True,encoding='utf-8',check=True).stdout
                if not clean and time.monotonic() - last_pull > 300:
                    last_pull = time.monotonic()
                    subprocess.run(['git','-C',str(REPO),'pull','--ff-only'],capture_output=True,check=True)
            sync(source, args.check)
            if args.publish_branch:
                publish(args.publish_branch, source)
        except Exception as error:
            if not args.watch:
                raise
            print('Sync paused:', error, flush=True)
        if not args.watch:
            break
        time.sleep(10 if args.publish_branch else 2)

if __name__ == '__main__':
    main()
