"""Hosted collector. No third-party dependencies; all outbound source traffic is pinned to validated public IPs."""
import argparse
import collections
import datetime as dt
import hashlib
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import time
import unicodedata
import urllib.parse
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

SEOUL = ZoneInfo('Asia/Seoul')
LIMIT = 4 * 1024 * 1024

def now():
    return dt.datetime.now(dt.timezone.utc)

def iso():
    return now().isoformat()

def report_date(at=None):
    return (at or now()).astimezone(SEOUL).date().isoformat()

def norm(s):
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', s or '')).strip()

def canonical(url):
    p = urllib.parse.urlsplit(url)
    if p.scheme not in ('https', 'http') or not p.hostname or p.username or p.password:
        raise ValueError('공개 HTTP(S) URL이 필요합니다')
    query = [(k,v) for k,v in urllib.parse.parse_qsl(p.query, keep_blank_values=True)
             if not k.lower().startswith('utm_') and k.lower() not in ('fbclid','gclid')]
    return urllib.parse.urlunsplit((p.scheme, p.netloc.lower(), p.path or '/', urllib.parse.urlencode(sorted(query)), ''))

def validate_url(url, domains, resolve=socket.getaddrinfo):
    p = urllib.parse.urlsplit(url)
    host = (p.hostname or '').lower()
    if p.scheme != 'https' or p.username or p.password or p.port not in (None,443) or host not in domains:
        raise ValueError('HTTPS 443 및 서버 허용 도메인만 수집할 수 있습니다')
    answers = resolve(host,443,type=socket.SOCK_STREAM)
    ips = sorted({a[4][0] for a in answers})
    if not ips or any(not ipaddress.ip_address(ip).is_global for ip in ips):
        raise ValueError('내부망·예약 주소는 수집할 수 없습니다')
    return p, ips

class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, host, ip):
        super().__init__(host,443,timeout=20,context=ssl.create_default_context())
        self.ip = ip
    def connect(self):
        sock = socket.create_connection((self.ip,443),self.timeout)
        try:
            self.sock = self._context.wrap_socket(sock,server_hostname=self.host)
        except Exception:
            sock.close()
            raise

def safe_fetch(url, domains, method='GET'):
    # Redirects are revalidated. No proxy, cookies, credentials, or ambient auth.
    for _ in range(4):
        p, ips = validate_url(url, domains)
        conn = PinnedHTTPS(p.hostname,ips[0])
        try:
            conn.request(method, urllib.parse.urlunsplit(('', '', p.path or '/', p.query, '')),
                         headers={'User-Agent':'ASEA-Govfund/1.0 (public-notice-monitor)','Accept-Encoding':'identity'})
            r = conn.getresponse()
            if r.status in (301,302,303,307,308):
                url = urllib.parse.urljoin(url,r.getheader('Location',''))
                continue
            if r.status != 200:
                raise ValueError(f'HTTP {r.status}; 접근 제한은 수동 확인')
            data = r.read(LIMIT+1) if method != 'HEAD' else b''
            if len(data)>LIMIT:
                raise ValueError('응답 크기 한도 초과')
            return data, r.getheader('Content-Type',''), url
        finally:
            conn.close()
    raise ValueError('리디렉션 한도 초과')

def text(node,*tags):
    for tag in tags:
        value=node.findtext(tag) or node.findtext('{*}'+tag)
        if value:
            return norm(value)
    return ''

def parse_feed(raw, base, issuer):
    if b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():
        raise ValueError('외부 엔티티를 포함한 XML은 거부합니다')
    root = ET.fromstring(raw)
    items = root.findall('.//item') or root.findall('.//{*}entry')
    if root.tag not in ('rss','feed','{http://www.w3.org/2005/Atom}feed') and not items:
        raise ValueError('지원하는 RSS/Atom 형식이 아닙니다; 수동 확인 필요')
    records=[]
    for item in items[:500]:
        title=text(item,'title','pblancNm')
        link=text(item,'link','pblancUrl')
        if not link:
            e=item.find('{*}link')
            link=e.get('href','') if e is not None else ''
        if not title or not link:
            continue
        try:
            url=canonical(urllib.parse.urljoin(base,link))
        except ValueError:
            continue
        records.append({'title':title,'issuer':text(item,'author','authorNm','jrsdInsttNm') or issuer,
          'url':url,'number':text(item,'pblancId','seq'), 'published':text(item,'pubDate','published'),
          'requirements':text(item,'description','summary','bsnsSumryCn'),
          'application_period_text':text(item,'reqstBeginEndDe','rceptPd'),
          'start':None,'deadline':None,'timezone':'Asia/Seoul', 'region':text(item,'areaNm'),
          'field':text(item,'pldirSportRealmLclasCodeNm'),'amount':'','submission':'', 'attachments':[],
          'schedule_note':'원문 신청 시작·마감 시각 확인 필요','event':'', 'requirements_verified':False})
    return records

def identity(n):
    if n.get('number'):
        return 'number:'+norm(n['issuer'])+':'+norm(n['number'])
    # Exact title+issuer fallback, no fuzzy merging that could hide separate notices.
    return 'title:'+norm(n['issuer'])+':'+norm(n['title'])

def status(n,at=None):
    at=at or now()
    if n.get('event') == '취소':
        return '취소'
    def parse(v):
        if not v or not re.search(r'T\d\d:\d\d',v):
            return None
        d=dt.datetime.fromisoformat(v.replace('Z','+00:00'))
        return d if d.tzinfo else None
    end=parse(n.get('deadline'))
    start=parse(n.get('start'))
    if not end:
        return '정정' if n.get('event') == '정정' else '미확인'
    if end<=at:
        return '마감'
    if n.get('event') == '정정':
        return '정정'
    if start and start>at:
        return '접수예정'
    if not start:
        return '발표'
    return '마감임박' if end-at<=dt.timedelta(days=7) else '접수중'

def review(n,profile,qualifications,evidence,at=None):
    # Legal eligibility is never inferred from title keywords or self-reported qualifications.
    return {'decision':'자격 확인 필요','manual':False,'reason':'원문 법적 요건 및 기관 증빙 대조에 대한 담당자 검토 필요',
      'requirements':n.get('requirements',''),'profile':profile,'qualifications':qualifications,
      'evidence':evidence,'participation':profile.get('participation','확인 필요'),'reviewed_at':(at or now()).isoformat(),
      'next_action':'원문·신청서식과 단독/컨소시엄 역할별 자격을 확인하고 판정 근거를 기록하세요.'}

def matches(n,rules):
    hay=norm(n['title']+' '+n.get('requirements','')).casefold()
    for r in rules:
        r=r.get('data',r)
        if any(x.casefold() in hay for x in r.get('exclude',[]) if x):
            return False,'제외어: '+', '.join(r.get('exclude',[]))
    if not rules:
        return True,''
    for r in rules:
        r=r.get('data',r)
        inc=r.get('include',[])
        if not inc or any(x.casefold() in hay for x in inc if x):
            return True,''
    return False,'등록된 포함어와 일치하지 않음'

class Database:
    def __init__(self):
        self.base=os.environ['SUPABASE_URL'].rstrip('/')
        p=urllib.parse.urlsplit(self.base)
        if p.scheme!='https' or not p.hostname.endswith('.supabase.co') or p.path:
            raise ValueError('SUPABASE_URL 설정 오류')
        self.key=os.environ['SUPABASE_SERVICE_ROLE_KEY']
    def request(self,path,method='GET',data=None):
        headers={'apikey':self.key,'Content-Type':'application/json','Prefer':'return=representation'}
        if self.key.startswith('eyJ'):
            headers['Authorization']='Bearer '+self.key
        req=urllib.request.Request(self.base+'/rest/v1/'+path,data=None if data is None else json.dumps(data,ensure_ascii=False).encode(),headers=headers,method=method)
        # Fixed Supabase host, never interpolate a source URL into this authenticated client.
        with urllib.request.urlopen(req,timeout=60) as res:
            body=res.read()
            return json.loads(body) if body else None
    def all(self,table):
        result=[]
        while True:
            batch=self.request(f'gf_{table}?select=*&order=id&limit=500&offset={len(result)}')
            result.extend(batch)
            if len(batch)<500:
                return result

def collect(db,run,fetch=safe_fetch):
    profiles=db.all('organization_profiles')
    profile=profiles[0]['data'] if profiles else {}
    qualifications=db.all('qualifications')
    evidence=db.all('evidence_files')
    sources={s['id']:s for s in db.all('source_sites')}
    urls=db.all('source_urls')
    rules=db.all('keyword_rules')
    existing=db.all('notices')
    previous_logs=db.all('source_run_logs')
    old={n['identity_key']:n for n in existing}
    by_url={canonical(n['data']['url']):n['identity_key'] for n in existing}
    accumulated={k:{'identity_key':k,'data':n['data'],'observations':[],'change':'existing'} for k,n in old.items()}
    logs=[]
    allowed=set(filter(None,os.environ.get('GOVFUND_ALLOWED_DOMAINS','www.bizinfo.go.kr,bizinfo.go.kr,www.moel.go.kr,mss.go.kr,www.mss.go.kr').split(',')))
    for u in sorted(urls, key=lambda u:int(sources[u['source_id']]['data'].get('priority',100))):
        source=sources[u['source_id']]
        if not u['active'] or (not run.get('test_source_id') and not source['active']) or (run.get('test_source_id') and u['source_id']!=run['test_source_id']):
            continue
        log={'source_url_id':u['id'],'source_name':source['data']['name'],'url':u['url'],'at':iso(),'count':0,'attempts':0}
        try:
            last_success=max((l['created_at'] for l in previous_logs if l.get('source_url_id')==u['id'] and l['data'].get('status')=='success'),default=None)
            interval=max(1,int(source['data'].get('interval_hours',24)))
            if not run.get('test_source_id') and last_success and now()-dt.datetime.fromisoformat(last_success.replace('Z','+00:00'))<dt.timedelta(hours=interval,minutes=-1):
                log.update(status='skipped',reason='조회 주기 미도래',last_success=last_success,finished_at=iso())
                logs.append(log)
                continue
            if u['kind'] not in ('RSS','API'):
                raise ValueError('HTML/수동 출처는 정책·전용 파서 확인 후 수동 등록; 자동 수집 안 함')
            if not source['data'].get('policy_confirmed'):
                raise ValueError('출처 수집 허용 정책 확인 필요')
            last_error=None
            for attempt in range(3):
                log['attempts']=attempt+1
                try:
                    raw,content_type,final=fetch(u['url'],allowed)
                    records=parse_feed(raw,final,source['data']['name'])
                    last_error=None
                    break
                except (OSError,ValueError,ET.ParseError) as exc:
                    last_error=exc
                    if attempt<2: time.sleep(2**attempt)
            if last_error:
                raise last_error
            for n in records:
                key=by_url.get(canonical(n['url'])) or identity(n)
                previous=accumulated.get(key)
                # Never erase manually confirmed schedules when a feed has no schedule fields.
                if previous:
                    for f in ('start','deadline','event','attachments','requirements_verified','region','field','amount','submission'):
                        if not n.get(f) and not (f in ('start','deadline') and n.get('application_period_text') != previous['data'].get('application_period_text')): n[f]=previous['data'].get(f,n.get(f))
                accepted,reason=matches(n,[r for r in rules if r['source_id']==source['id']])
                n['excluded']=not accepted
                n['exclusion_reason']=reason
                changed=previous is not None and previous['data']!=n
                if changed and n.get('event') != '취소':
                    n['event']='정정'
                change='new' if previous is None else ('changed' if changed else previous.get('change','existing'))
                observations=previous['observations'] if previous else []
                observations.append({'source_url_id':u['id'],'collected_at':iso(),'data':n.copy()})
                accumulated[key]={'identity_key':key,'data':n,'observations':observations,'change':change}
                by_url[canonical(n['url'])]=key
            log.update(status='success',count=len(records),finished_at=iso())
        except Exception as exc:
            log.update(status='failed',error=str(exc)[:500],finished_at=iso())
        logs.append(log)
    if not logs:
        logs.append({'source_url_id':None,'status':'failed','error':'조회할 활성 URL 없음; 감시 범위 미설정','count':0,'at':iso()})
    counters=collections.Counter()
    notices=[]
    for n in accumulated.values():
        attachments=[]
        for a in n['data'].get('attachments',[]):
            checked={**a,'checked_at':iso()}
            try:
                fetch(a['url'],allowed,method='HEAD')
                checked['link_status']='접근 가능'
            except Exception:
                checked['link_status']='오류/수동 확인 필요'
            attachments.append(checked)
        n['data']['attachments']=attachments
        n['status']=status(n['data'])
        n['review']=review(n['data'],profile,qualifications,evidence)
        n['next_action']=n['review']['next_action']
        if n['data'].get('excluded'): counters['제외']+=1
        else:
            counters[n['status']]+=1
            counters['확인필요']+=1
            if n['change']=='new': counters['신규']+=1
            if n['change']=='changed': counters['변경']+=1
        end=n['data'].get('deadline')
        if end and n['status'] in ('접수중','마감임박'):
            days=(dt.datetime.fromisoformat(end.replace('Z','+00:00')).astimezone(SEOUL).date()-now().astimezone(SEOUL).date()).days
            n['deadline_alert']=days if days in (7,3,1) else None
        notices.append(n)
    counters['수집실패']=sum(x['status']=='failed' for x in logs)
    report={'run_id':run['id'],'report_date':run['report_date'],'generated_at':iso(),'counts':dict(counters),
            'message':'신규 공고 없음' if not counters['신규'] else f"신규 공고 {counters['신규']}건",'coverage':logs,
            'profile_snapshot':profile,'qualification_snapshot':qualifications,'evidence_snapshot':evidence,'test_source_id':run.get('test_source_id')}
    return {'p_run':run['id'],'p_profile':profile,'p_notices':notices,'p_logs':logs,'p_report':report}

def execute(db,run):
    if run['status'] in ('complete','partial'): return
    db.request('gf_daily_runs?id=eq.'+run['id'],'PATCH',{'status':'running','error':None})
    try:
        result=collect(db,run)
        report=db.request('rpc/gf_commit_run','POST',result)
        print(json.dumps({'run_id':run['id'],'report_date':run['report_date'],'report_id':report,'counts':result['p_report']['counts']},ensure_ascii=False))
    except Exception:
        # Do not dump authenticated request bodies, source query strings, or credentials into CI logs.
        db.request('gf_daily_runs?id=eq.'+run['id'],'PATCH',{'status':'failed','error':'실행 실패: 관리자 서버 로그 및 설정 확인 필요'})
        raise RuntimeError('실행 실패; 보고서 미저장, 동일 실행 키로 재시도 가능') from None

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--queue-only',action='store_true')
    args=p.parse_args()
    db=Database()
    if not args.queue_only:
        date=report_date()
        key='daily:'+date
        runs=db.request('gf_daily_runs?run_key=eq.'+key)
        run=runs[0] if runs else db.request('gf_daily_runs','POST',{'run_key':key,'report_date':date})[0]
        execute(db,run)
    for run in db.request('gf_daily_runs?status=eq.queued&order=created_at&limit=10'):
        execute(db,run)

if __name__=='__main__':
    main()
