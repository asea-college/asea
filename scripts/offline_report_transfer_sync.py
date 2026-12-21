"""Start the opted-in, tested Report Transfer code publisher. No document sync."""
import ctypes,json,os,subprocess,sys
from pathlib import Path

def main():
    source=Path(__file__).resolve().parents[2]
    config=source/'shared/data/report_transfer_sync.json'
    if not config.is_file():return
    settings=json.loads(config.read_text(encoding='utf-8-sig'))
    if settings.get('enabled') is not True:return
    kernel=ctypes.WinDLL('kernel32',use_last_error=True)
    kernel.CreateMutexW.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_wchar_p]
    kernel.CreateMutexW.restype=ctypes.c_void_p
    kernel.CloseHandle.argtypes=[ctypes.c_void_p]
    mutex=kernel.CreateMutexW(None,False,'Local\\ASEAReportTransferCodeSync')
    if not mutex:return
    if ctypes.get_last_error()==183:
        kernel.CloseHandle(mutex);return
    try:
        checkout=Path(settings['checkout']).resolve()
        script=checkout/'scripts/sync-report-transfer.py'
        if not script.is_file():return
        log=Path(os.environ['LOCALAPPDATA'])/'AHKWork/report-transfer-sync.log'
        log.parent.mkdir(parents=True,exist_ok=True)
        if log.exists() and log.stat().st_size>2000000:log.replace(log.with_suffix('.previous.log'))
        env=dict(os.environ)
        env.update(GIT_TERMINAL_PROMPT="0",GCM_INTERACTIVE="Never")
        chrome=Path(os.environ.get('PROGRAMFILES','C:/Program Files'))/'Google/Chrome/Application/chrome.exe'
        if chrome.is_file():env['REPORT_TRANSFER_CHROME']=str(chrome)
        with log.open('a',encoding='utf-8') as output:
            subprocess.run([sys.executable,'-u',str(script),'--source',str(source),'--watch','--publish-branch',settings.get('branch','main')],cwd=checkout,env=env,stdout=output,stderr=output,creationflags=0x08000000)
    finally:kernel.CloseHandle(mutex)

if __name__=='__main__':main()
