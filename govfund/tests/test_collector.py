import datetime as dt
import json
import pathlib
import sys
import unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from collector import *

AT=dt.datetime(2026,12,21,0,0,tzinfo=dt.timezone.utc)
RSS=b'<rss><channel><item><title>Training</title><link>https://www.mss.go.kr/notice?id=1</link><description>consortium only</description></item></channel></rss>'
SOURCE='00000000-0000-4000-8000-000000000310'
URL_ID='00000000-0000-4000-8000-000000000311'
class FakeDB:
 def __init__(self):
  self.tables={'organization_profiles':[{'data':{'legal_status':'unverified'}}], 'qualifications':[], 'evidence_files':[],
   'source_sites':[{'id':SOURCE,'active':True,'data':{'name':'Ministry','policy_confirmed':True}}],
   'source_urls':[{'id':URL_ID,'source_id':SOURCE,'active':True,'kind':'RSS','url':'https://www.mss.go.kr/rss'}], 'keyword_rules':[],'notices':[],'source_run_logs':[]}
 def all(self,t):return self.tables[t]

def run():return {'id':'00000000-0000-4000-8000-000000000001','report_date':'2026-12-21'}
class CollectorTests(unittest.TestCase):
 def test_korean_date_boundary(self):
  self.assertEqual(report_date(dt.datetime(2026,12,20,15,0,tzinfo=dt.timezone.utc)),'2026-12-21')
  self.assertEqual(report_date(dt.datetime(2026,12,20,14,59,tzinfo=dt.timezone.utc)),'2026-12-20')
 def test_deadline_time_missing(self):
  self.assertEqual(status({'deadline':'2026-12-22'},AT),'미확인')
  self.assertEqual(status({'deadline':'2026-12-22T18:00:00'},AT),'미확인')
 def test_schedule_states(self):
  self.assertEqual(status({'start':'2026-12-22T00:00:00+09:00','deadline':'2026-12-29T18:00:00+09:00'},AT),'접수예정')
  self.assertEqual(status({'start':'2026-12-20T00:00:00+09:00','deadline':'2026-12-22T18:00:00+09:00'},AT),'마감임박')
  self.assertEqual(status({'deadline':AT.isoformat()},AT),'마감')
  self.assertEqual(status({'event':'취소'},AT),'취소')
 def test_profile_without_evidence(self):
  r=review({'requirements':'school'},{'legal_status':'school'},[],[],AT)
  self.assertEqual(r['decision'],'자격 확인 필요')
  self.assertFalse(r['manual'])
 def test_consortium_only_not_approved(self):
  self.assertEqual(review({'requirements':'consortium only'},{'participation':'단독만 검토'},[],[],AT)['decision'],'자격 확인 필요')
 def test_snapshot_profile_not_inferred(self):
  db=FakeDB();out=collect(db,run(),lambda *_:(RSS,'text/xml','https://www.mss.go.kr/rss'))
  self.assertEqual(out['p_notices'][0]['review']['profile'],{'legal_status':'unverified'})
 def test_zero_records_report(self):
  db=FakeDB();out=collect(db,run(),lambda *_:(b'<rss><channel/></rss>','text/xml','https://www.mss.go.kr/rss'))
  self.assertEqual(out['p_report']['message'],'신규 공고 없음')
  self.assertEqual(out['p_logs'][0]['status'],'success')
 def test_api_error_not_zero_success(self):
  with self.assertRaises(ValueError):parse_feed(b'<response><error>key required</error></response>','https://x','x')
 def test_duplicate_sources_preserved(self):
  db=FakeDB();db.tables['source_urls'].append({**db.tables['source_urls'][0],'id':'00000000-0000-4000-8000-000000000312'})
  out=collect(db,run(),lambda *_:(RSS,'text/xml','https://www.mss.go.kr/rss'))
  self.assertEqual(len(out['p_notices']),1)
  self.assertEqual(len(out['p_notices'][0]['observations']),2)
 def test_same_title_deadline_correction(self):
  n={'title':'Training','issuer':'Ministry','url':'https://www.mss.go.kr/notice?id=1','deadline':'2026-12-22T18:00:00+09:00'}
  m={**n,'deadline':'2026-12-25T18:00:00+09:00'}
  self.assertEqual(identity(n),identity(m));self.assertNotEqual(n,m)
 def test_repeat_run_not_new(self):
  db=FakeDB();fetch=lambda *_:(RSS,'text/xml','https://www.mss.go.kr/rss')
  out=collect(db,run(),fetch)
  db.tables['notices']=[{'identity_key':n['identity_key'],'data':n['data']} for n in out['p_notices']]
  repeated=collect(db,run(),fetch)
  self.assertEqual(repeated['p_report']['message'],'신규 공고 없음')
  self.assertEqual(repeated['p_notices'][0]['change'],'existing')
 def test_partial_failure(self):
  db=FakeDB();db.tables['source_urls'].append({**db.tables['source_urls'][0],'id':'00000000-0000-4000-8000-000000000312','kind':'수동'})
  out=collect(db,run(),lambda *_:(RSS,'text/xml','https://www.mss.go.kr/rss'))
  self.assertEqual(out['p_report']['counts']['수집실패'],1)
  self.assertEqual(len(out['p_notices']),1)
 def test_no_sources_is_not_success(self):
  db=FakeDB();db.tables['source_urls']=[]
  self.assertEqual(collect(db,run())['p_report']['counts']['수집실패'],1)
 def test_exclusion_reason(self):
  self.assertEqual(matches({'title':'KAI purchase'},[{'exclude':['purchase']}]),(False,'제외어: purchase'))
 def test_ssrf_rejects_mixed_dns(self):
  def resolver(*a,**k):return [(None,None,None,None,('8.8.8.8',443)),(None,None,None,None,('127.0.0.1',443))]
  with self.assertRaises(ValueError):validate_url('https://www.mss.go.kr/rss',{'www.mss.go.kr'},resolver)
 def test_ssrf_rejects_private_ipv6(self):
  def resolver(*a,**k):return [(None,None,None,None,('::ffff:127.0.0.1',443))]
  with self.assertRaises(ValueError):validate_url('https://www.mss.go.kr/rss',{'www.mss.go.kr'},resolver)
 def test_ssrf_rejects_urls(self):
  for u in ['http://www.mss.go.kr/rss','https://www.mss.go.kr:8443/rss','https://user:pass@www.mss.go.kr/rss','https://www.mss.go.kr.evil.test/rss','https://127.0.0.1/rss']:
   with self.subTest(url=u),self.assertRaises(ValueError):validate_url(u,{'www.mss.go.kr'})
 def test_ssrf_redirect_revalidated(self):
  class Connection:
   def __init__(self,*a):pass
   def request(self,*a,**k):pass
   def getresponse(self):return self
   status=302
   def getheader(self,*a):return 'https://127.0.0.1/secret'
   def close(self):pass
  with patch('collector.PinnedHTTPS',Connection),patch('collector.socket.getaddrinfo',return_value=[(None,None,None,None,('8.8.8.8',443))]):
   with self.assertRaises(ValueError):safe_fetch('https://www.mss.go.kr/rss',{'www.mss.go.kr'})
 def test_xml_entity_rejected(self):
  with self.assertRaises(ValueError):parse_feed(b'<!DOCTYPE x><rss/>','https://x','x')
 def test_canonical_tracking(self):
  self.assertEqual(canonical('https://www.mss.go.kr/notice?id=1&utm_source=x#top'),'https://www.mss.go.kr/notice?id=1')

 def test_interval_skips_early_poll(self):
  db=FakeDB();db.tables['source_run_logs']=[{'source_url_id':URL_ID,'created_at':iso(),'data':{'status':'success'}}]
  out=collect(db,run(),lambda *_:self.fail('should not fetch'))
  self.assertEqual(out['p_logs'][0]['status'],'skipped')
  self.assertEqual(out['p_report']['counts']['수집실패'],0)
 def test_period_correction_clears_confirmed_deadline(self):
  db=FakeDB();fetch=lambda *_:(RSS,'text/xml','https://www.mss.go.kr/rss')
  n=collect(db,run(),fetch)['p_notices'][0]
  n['data']['deadline']='2026-12-25T18:00:00+09:00'
  db.tables['notices']=[{'identity_key':n['identity_key'],'data':n['data']}]
  raw=RSS.replace(b'<description>',b'<rceptPd>2026-12-30</rceptPd><description>')
  out=collect(db,run(),lambda *_:(raw,'text/xml','https://www.mss.go.kr/rss'))
  self.assertIsNone(out['p_notices'][0]['data']['deadline'])
  self.assertEqual(out['p_notices'][0]['change'],'changed')

if __name__=='__main__':unittest.main()
