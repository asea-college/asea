"""Configure the requested F2+T -> tested online release publisher on this PC."""
import argparse, json, shutil, subprocess
from pathlib import Path

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source',required=True,type=Path)
parser.add_argument('--checkout',required=True,type=Path)
parser.add_argument('--enable',action='store_true')
args=parser.parse_args()
source=args.source.resolve();checkout=args.checkout.resolve()
remote=subprocess.check_output(['git','-C',str(checkout),'remote','get-url','origin'],text=True).strip().removesuffix('.git')
if remote!='https://github.com/asea-college/asea':raise SystemExit('Unexpected repository')
branch=subprocess.check_output(['git','-C',str(checkout),'branch','--show-current'],text=True).strip()
if branch!='main':raise SystemExit('Use a dedicated clean main checkout for the publisher')
script=source/'shared/py/report_transfer_sync.py'
script.parent.mkdir(parents=True,exist_ok=True)
shutil.copyfile(Path(__file__).with_name('offline_report_transfer_sync.py'),script)
config=source/'shared/data/report_transfer_sync.json'
if config.exists():
    previous=json.loads(config.read_text(encoding='utf-8-sig'))
    if previous.get('checkout')!=str(checkout):raise SystemExit('An existing publisher uses another checkout; preserve its configuration')
config.parent.mkdir(parents=True,exist_ok=True)
config.write_text(json.dumps({'enabled':args.enable,'checkout':str(checkout),'branch':'main'},ensure_ascii=False,indent=2),encoding='utf-8')
print('Publisher configured:',config,'enabled='+str(args.enable))
