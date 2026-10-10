"""CP81 read-only domain HTTP/browser proof with exact UUID-owned native sessions."""
import json,os,pathlib,time,unittest,uuid
from tests import test_next_cms_logout_stage as logout_fixture
from tests.next_cms_http_helpers import HttpClient,encode_cookie,safe_json,private_headers
ROOT=pathlib.Path(__file__).resolve().parents[1]
BASE=os.environ.get('WEACT_NEXT_CMS_ANIMALS_TEST_URL')
ENABLED=BASE=='http://127.0.0.1:18082' and all(os.environ.get(k)=='1' for k in ['WEACT_STAGE_TEST_ALLOW','WEACT_NEXT_CMS_ANIMALS_TEST_ALLOW','WEACT_NEXT_CMS_LOGOUT_TEST_ALLOW'])
FIELDS={'id','version','name','species','protection','adoption','application','publication','isPublic','publicTab','updatedAt','canEdit'}
def proof(run,stack,*,result='FAIL',metrics=None,residual=None):
 allowed={'managementTotal','availableTotal','preparingTotal','adoptedTotal','honoraryTotal','browserViewports','deniedRequests','domainReadWithoutCmsView','disabledDenied','customerWrites'}
 if str(uuid.UUID(run))!=run or uuid.UUID(run).version!=4 or str(uuid.UUID(stack))!=stack or uuid.UUID(stack).version!=4 or result not in ('PASS','FAIL'):raise AssertionError('Domain animal proof rejected')
 metrics=dict(metrics or {})
 counts=allowed-{'domainReadWithoutCmsView','disabledDenied'}
 if set(metrics)-allowed or any((type(v)is not int or v<0) if k in counts else type(v)is not bool for k,v in metrics.items()) or metrics.get('customerWrites',0)!=0:raise AssertionError('Domain animal proof rejected')
 if residual is not None and (set(residual)!={'users','posts','media','projections','options','s3Objects'} or any(type(v)is not int or v<0 for v in residual.values())):raise AssertionError('Domain animal proof rejected')
 data={'checkpoint':'cp81','fixtureRun':run,'stackRun':stack,'result':result,'scope':'read-only domain animals','customerWrites':0,**metrics}
 if residual is not None:data['residual']=residual
 (ROOT/'artifacts').mkdir(parents=True,exist_ok=True)
 (ROOT/'artifacts/next-cms-cp81-animals-http-proof.json').write_text(json.dumps(data,indent=2,sort_keys=True)+'\n')
class AnimalProofProtocol(unittest.TestCase):
 def test_proof_allowlist_and_exact_uuid(self):
  import tempfile
  from unittest.mock import patch
  with tempfile.TemporaryDirectory() as temp:
   p=pathlib.Path(temp);(p/'artifacts').mkdir();run,stack=str(uuid.uuid4()),str(uuid.uuid4())
   with patch(__name__+'.ROOT',p):
    proof(run,stack,metrics={'managementTotal':0});self.assertEqual(json.loads((p/'artifacts/next-cms-cp81-animals-http-proof.json').read_text())['result'],'FAIL')
    for values in [{'privateCookie':'private'},{'managementTotal':-1},{'rawError':'secret'},{'managementTotal':True},{'disabledDenied':0},{'customerWrites':1}]:
     with self.assertRaisesRegex(AssertionError,'^Domain animal proof rejected$'):proof(run,stack,metrics=values)
@unittest.skipUnless(ENABLED,'Domain animal HTTP requires exact owned opt-ins')
class AnimalStage(unittest.TestCase):
 def check(self,ok,label):
  if not ok:raise AssertionError('Domain animal proof failed: '+label)
 def request(self,client,path,expected=200):
  status,headers,raw=client.request(path);self.check(status==expected,'http-status');private_headers(headers);data=safe_json(raw)
  if expected==200 and path.startswith('/api/cms/animals/'):
   self.check(set(data)==FIELDS|{'sex','notes'},'detail-allowlist')
  if expected==200 and '?' in path or (expected==200 and path=='/api/cms/animals'):
   self.check(set(data)=={'items','total','offset','limit','hasMore'} and data['limit']==24,'page-allowlist')
   for row in data['items']:self.check(set(row)==FIELDS and row['canEdit'] is False,'summary-allowlist')
  return data
 def browser(self,cookie,width):
  from playwright.sync_api import sync_playwright
  phase='launch'
  try:
   with sync_playwright() as pw:
    browser=pw.chromium.launch()
    try:
     context=browser.new_context(viewport={'width':width,'height':900})
     try:
      name,value=cookie.split('=',1);context.add_cookies([{'name':name,'value':value,'url':BASE,'httpOnly':True,'sameSite':'Lax'}]);page=context.new_page();phase='entry';r=page.goto(BASE+'/admin/animals',wait_until='domcontentloaded');self.check(r is not None and r.status==200,'browser-status')
      phase='discovery';page.goto(BASE+'/admin',wait_until='domcontentloaded');link=page.get_by_role('link',name='개체관리',exact=True);link.wait_for();
      with page.expect_navigation(wait_until='domcontentloaded'):link.click()
      page.get_by_role('heading',name='개체관리',exact=True).wait_for();phase='layout';self.check(page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'),'browser-overflow');self.check(page.get_by_role('button',name='저장',exact=True).count()==0,'read-only-buttons')
      phase='detail';page.get_by_role('button',name='상세 보기',exact=False).first.click();page.get_by_role('heading',level=2).wait_for();self.check(page.get_by_text('개체 번호',exact=True).count()==1,'detail-identity');self.check(page.evaluate('document.documentElement.scrollWidth <= window.innerWidth'),'detail-overflow');page.get_by_role('button',name='목록으로',exact=True).click();phase='complete'
     finally:context.close()
    finally:browser.close()
  except Exception:raise AssertionError('Domain animal browser failed: '+phase) from None
 def test_domain_management_is_independent_of_public_adoption_feed(self):
  run=os.environ.get('WEACT_NEXT_CMS_ANIMALS_RUN') or str(uuid.uuid4());stack=os.environ.get('WEACT_NEXT_CMS_HTTP_STACK_RUN');logout_fixture.logout_preflight(BASE,stack)
  owned=logout_fixture.NextCmsLogoutStage();owned.run=run;metrics={};residual=None;result='FAIL';attempted=False;proof(run,stack)
  try:
   attempted=True;f=owned.fixture_command('setup');cookie=encode_cookie(f['cookieName'],f['cookies'][0]);client=HttpClient(BASE,cookie);before=owned.fixture_command('inspect')
   self.request(HttpClient(BASE),'/api/cms/animals',401);self.request(client,'/api/cms/animals?actor=7',400);self.request(client,'/api/cms/animals?offset=01',400);self.request(client,'/api/cms/animals/bad',400);self.request(client,'/api/cms/animals/12345678-1234-4234-8234-123456789abc',404)
   all_page=self.request(client,'/api/cms/animals');metrics['managementTotal']=all_page['total'];self.check(all_page['total']>0,'real-domain-data')
   for tab in ['available','preparing','adopted','honorary']:
    p=self.request(client,'/api/cms/animals?publicTab='+tab);metrics[tab+'Total']=p['total'];self.check(p['total']<=all_page['total'] and all(row['publicTab']==tab for row in p['items']),'public-membership')
   item=all_page['items'][0];detail=self.request(client,'/api/cms/animals/'+item['id']);self.check(detail['id']==item['id'] and detail['version']==item['version'] and detail['canEdit']is False,'domain-identity')
   self.check(owned.fixture_command('inspect')['snapshotHash']==before['snapshotHash'],'read-session-unchanged');owned.fixture_command('deny-view');self.request(client,'/api/cms/workspace',403);self.request(client,'/api/cms/animals');metrics['domainReadWithoutCmsView']=True
   self.browser(cookie,375);self.browser(cookie,1440);metrics['browserViewports']=2
   owned.fixture_command('disable');self.request(client,'/api/cms/animals',401);self.request(client,'/api/cms/animals/'+item['id'],401);metrics.update(disabledDenied=True,deniedRequests=8);result='PASS'
  finally:
   if attempted:
    owned.fixture_command('restore');residual=owned.fixture_command('cleanup')['residual'];self.check(all(v==0 for v in residual.values()),'cleanup-zero')
   proof(run,stack,result=result,metrics=metrics,residual=residual)
