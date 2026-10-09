"""Opt-in real WP-session/BFF test; stage MariaDB, own short-lived account only."""
import json, os, pathlib, subprocess, unittest, urllib.request, urllib.error, urllib.parse
ROOT=pathlib.Path(__file__).resolve().parents[1]
BASE=os.environ.get('WEACT_NEXT_CMS_AUTH_TEST_URL')
@unittest.skipUnless(BASE, 'Set WEACT_NEXT_CMS_AUTH_TEST_URL for stage-backed session verification')
class NextCmsAuthStage(unittest.TestCase):
    def command(self, mode):
        args=['docker','compose','--env-file','.env','--env-file','.env.runtime','run','--rm','-T','--no-deps','--user','33:33','-e','WEACT_NEXT_CMS_BRIDGE_ENABLED=1','-e','WEACT_CMS_FIXTURE_MODE='+mode]
        if getattr(self,'fixture',None):args+=['-e','WEACT_CMS_FIXTURE_ID='+str(self.fixture['id']),'-e','WEACT_CMS_FIXTURE_LOGIN='+self.fixture['login']]
        args+=['wpcli','wp','eval','require "/workspace/scripts/fixtures/next-cms-session.php";']
        proc=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=60)
        # Do not include cookie/token/password or raw WP errors in assertion output.
        self.assertEqual(proc.returncode,0,'Test-owned fixture operation failed: '+mode)
        return json.loads(proc.stdout)
    def request(self,path,cookie=True,method='GET',origin=None):
        hdr={'Accept':'application/json'}
        if cookie:hdr['Cookie']=self.cookie
        if origin:hdr['Origin']=origin
        req=urllib.request.Request(BASE+path,headers=hdr,method=method)
        try:r=urllib.request.urlopen(req,timeout=20)
        except urllib.error.HTTPError as e:r=e
        try:body=r.read().decode();return r.status,r.headers,body
        finally:r.close()
    def test_online_session_scope_revocation_and_cleanup(self):
        self.fixture=None
        self.fixture=self.command('create')
        self.cookie=self.fixture['cookieName']+'='+urllib.parse.quote(self.fixture['cookieValue'],safe='')
        try:
            self.assertFalse(self.fixture['nativeEditCap'],'View-only account must not receive editing capabilities')
            status,headers,body=self.request('/api/cms/workspace',cookie=False)
            self.assertEqual(status,401);self.assertEqual(headers['Cache-Control'],'private, no-store')
            status,headers,body=self.request('/api/cms/workspace')
            self.assertEqual(status,200,'Authenticated workspace failed')
            ws=json.loads(body);self.assertEqual([r['id'] for r in ws['resources']],['stories.rescue'])
            self.assertNotIn('restNonce',body);self.assertNotIn(self.fixture['cookieValue'],body)
            status,_,body=self.request('/api/cms/items?resource=stories.rescue&perPage=20&page=1&sort=published_desc')
            self.assertEqual(status,200,'Authorized list failed');page=json.loads(body)
            self.assertGreater(page['total'],0);self.assertLessEqual(len(page['items']),20)
            item=page['items'][0];self.assertEqual(item['category'],'rescue');self.assertFalse(item['operations']['edit'])
            self.assertRegex(item['version'],r'^sha256:[0-9a-f]{64}$')
            status,_,body=self.request('/api/cms/detail?'+urllib.parse.urlencode({'resource':'stories.rescue','id':item['id']}))
            self.assertEqual(status,200,'Authorized detail failed');doc=json.loads(body);self.assertEqual(doc['publicId'],item['publicId']);self.assertFalse(doc['compatibility']['editable'])
            status,_,_=self.request('/api/cms/items?resource=stories.press');self.assertEqual(status,403)
            self.assertIsNotNone(self.fixture['otherPostId'])
            status,_,_=self.request('/api/cms/detail?'+urllib.parse.urlencode({'resource':'stories.rescue','id':'wp:'+str(self.fixture['otherPostId'])}));self.assertEqual(status,404)
            status,_,_=self.request('/api/cms/detail?'+urllib.parse.urlencode({'resource':'stories.press','id':item['id']}));self.assertEqual(status,403)
            status,_,_=self.request('/api/cms/items',method='POST',origin=BASE);self.assertEqual(status,int(os.environ.get('WEACT_NEXT_CMS_AUTH_WRITE_STATUS','503')))
            if os.environ.get('WEACT_NEXT_CMS_AUTH_BROWSER')=='1':
                from playwright.sync_api import sync_playwright
                with sync_playwright() as pw:
                    browser=pw.chromium.launch()
                    try:
                        for width in (375,1440):
                            context=browser.new_context(viewport={'width':width,'height':900})
                            context.add_cookies([{'name':self.fixture['cookieName'],'value':urllib.parse.quote(self.fixture['cookieValue'],safe=''),'url':BASE,'httpOnly':True,'sameSite':'Lax'}])
                            page=context.new_page();errors=[];page.on('pageerror',lambda err:errors.append(str(err)))
                            self.assertEqual(page.goto(BASE+'/admin').status,200)
                            page.get_by_role('table',name='콘텐츠 목록').wait_for()
                            page.get_by_role('button',name='보기',exact=True).first.click()
                            page.get_by_role('region',name='읽기 전용 원문').wait_for()
                            self.assertEqual(page.locator('.ProseMirror').count(),0)
                            self.assertEqual(page.get_by_role('button',name='게시',exact=True).count(),0)
                            self.assertFalse(page.evaluate('document.documentElement.scrollWidth > window.innerWidth'))
                            if errors:
                                error_path=ROOT/'artifacts'/'next-cms-auth-hydration.txt';error_path.write_text(errors[0]);error_path.chmod(0o600)
                                print('Browser error summary: '+errors[0].splitlines()[0][:240])
                            self.assertEqual(len(errors),0,'Hydration/runtime errors in real-data workspace')
                            context.close()
                    finally:browser.close()
            self.command('disable');status,_,_=self.request('/api/cms/workspace');self.assertEqual(status,401)
            self.command('enable');status,_,_=self.request('/api/cms/workspace');self.assertEqual(status,200)
            self.command('revoke');status,_,_=self.request('/api/cms/workspace');self.assertEqual(status,401)
        finally:
            self.command('cleanup');self.fixture=None
if __name__=='__main__':unittest.main()
