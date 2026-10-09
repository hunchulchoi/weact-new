"""Opt-in atomic drafts through the Next BFF, stage MariaDB only, own short-lived fixtures."""
import concurrent.futures,hashlib,json,os,pathlib,subprocess,unittest,urllib.request,urllib.error,urllib.parse,uuid
ROOT=pathlib.Path(__file__).resolve().parents[1]
BASE=os.environ.get('WEACT_NEXT_CMS_MUTATION_TEST_URL')
@unittest.skipUnless(BASE,'Set WEACT_NEXT_CMS_MUTATION_TEST_URL for owned stage draft verification')
class NextCmsMutationStage(unittest.TestCase):
    def fixture_command(self,mode):
        args=['docker','compose','--env-file','.env','--env-file','.env.runtime','run','--rm','-T','--no-deps','--user','33:33','-e','WEACT_NEXT_CMS_BRIDGE_ENABLED=1','-e','WEACT_NEXT_CMS_WRITE_SCOPE='+('fixture' if mode in ('native-guard','connection-fault','receipt-fault','policy-race','token-race') else 'disabled'),'-e','WEACT_CMS_FIXTURE_MODE='+mode]
        if getattr(self,'fixture',None):
            for name,key in [('ID','id'),('POST_ID','postId'),('LOGIN','login'),('RUN','run')]:args+=['-e','WEACT_CMS_FIXTURE_'+name+'='+str(self.fixture[key])]
        args+=['wpcli','wp','eval','require "/workspace/scripts/fixtures/next-cms-mutation.php";']
        p=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,timeout=60)
        self.assertEqual(p.returncode,0,'Owned fixture operation failed: '+mode)
        return json.loads(p.stdout)
    def request(self,path,body=None,origin=None):
        headers={'Cookie':self.cookie,'Accept':'application/json'}
        if body is not None:headers.update({'Content-Type':'application/json','Origin':origin or BASE})
        request=urllib.request.Request(BASE+'/api/cms/'+path,headers=headers,data=json.dumps(body,ensure_ascii=False).encode() if body is not None else None)
        try:r=urllib.request.urlopen(request,timeout=30)
        except urllib.error.HTTPError as e:r=e
        with r:return r.status,r.headers,json.loads(r.read())
    def test_atomic_drafts_concurrent_retry_revisions_scope_and_cleanup(self):
        self.fixture=None;self.fixture=self.fixture_command('create')
        self.cookie=self.fixture['cookieName']+'='+urllib.parse.quote(self.fixture['cookieValue'],safe='')
        try:
            self.assertFalse(self.fixture['nativeEditCap'])
            params=urllib.parse.urlencode({'resource':'stories.rescue','id':'wp:'+str(self.fixture['postId'])})
            status,_,doc=self.request('detail?'+params);self.assertEqual(status,200,'Own draft detail failed');self.assertTrue(doc['compatibility']['editable'])
            status,_,listing=self.request('items?resource=stories.rescue&page=1&perPage=50');self.assertEqual(status,200)
            real=next(item for item in listing['items'] if item['sourceId']!=self.fixture['postId']);self.assertFalse(real['operations']['edit'])
            real_payload={key:real[key] for key in ('id','resource','version','title','category')};real_payload.update({'html':'<p>must never persist</p>','intent':'draft','mutationId':str(uuid.uuid4())})
            self.assertEqual(self.request('save',real_payload)[0],403,'Real customer source must remain fenced')
            self.assertTrue(self.fixture_command('native-guard')['blocked'],'Native writer must not bypass CAS')
            original=self.fixture_command('inspect')
            payload={k:doc[k] for k in ('id','resource','version','title','html','category')};payload.update({'title':'동시 저장 검증','html':'<p>한글 "따옴표" \\ 경로</p>','intent':'draft','mutationId':str(uuid.uuid4())})
            alternate={**payload,'title':'두 번째 요청','html':'<p>경쟁 요청</p>','mutationId':str(uuid.uuid4())}
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
                outcomes=list(pool.map(lambda data:self.request('save',data),[payload,alternate]))
            self.assertEqual(sorted(result[0] for result in outcomes),[200,409],'Exactly one concurrent CAS must succeed')
            winner=0 if outcomes[0][0]==200 else 1;winning=[payload,alternate][winner];saved=outcomes[winner][2]
            self.assertNotEqual(saved['version'],doc['version']);self.assertEqual(saved['publicId'],self.fixture['publicId'])
            inspect=self.fixture_command('inspect');self.assertTrue(inspect['projectionMatches']);self.assertEqual(inspect['originalBodyHash'],original['bodyHash']);self.assertEqual(inspect['counter'],1);self.assertEqual(inspect['receiptCount'],1)
            self.assertIn(original['bodyHash'],inspect['revisionHashes']);self.assertIn(hashlib.sha256(winning['html'].encode()).hexdigest(),inspect['revisionHashes'])
            status,headers,replayed=self.request('save',winning);self.assertEqual(status,200);self.assertEqual(replayed['version'],saved['version']);self.assertEqual(headers['Cache-Control'],'private, no-store')
            self.assertEqual(self.fixture_command('inspect'),inspect,'Replay must not add revisions or mutate canonical data')
            status,_,history=self.request('revisions?'+params);self.assertEqual(status,200);self.assertGreaterEqual(len(history['items']),2)
            self.assertNotIn('html',json.dumps(history));self.assertEqual(history['contentId'],doc['id'])
            changed={**winning,'title':'UUID 재사용 변경'};self.assertEqual(self.request('save',changed)[0],409)
            next_input={**winning,'version':saved['version'],'mutationId':str(uuid.uuid4())}
            self.assertEqual(self.request('save',{**next_input,'actor':999})[0],400)
            self.assertEqual(self.request('save',{**next_input,'html':'<figure><figcaption>캡션</figcaption></figure>'})[0],422)
            self.assertEqual(self.request('save',next_input,origin='https://evil.test')[0],403)
            self.assertEqual(self.request('save',{**next_input,'intent':'publish'})[0],422)
            self.assertEqual(self.fixture_command('inspect'),inspect,'Rejected requests must preserve source/history')
            for fault,expected in [('receipt-fault',503),('connection-fault',503),('policy-race',403),('token-race',401)]:
                evidence=self.fixture_command(fault);self.assertTrue(evidence['injected'],fault+' must execute');self.assertEqual(evidence['status'],expected);self.assertTrue(evidence['unchanged']);self.assertTrue(evidence['rolledBackRevisionsEvicted'])
                self.assertEqual(self.fixture_command('inspect'),inspect,'Native fault/race must preserve canonical/history')
            for body in ('<p>two  spaces</p>','<p>two spaces</p>'):
                status,_,saved=self.request('save',{**next_input,'version':saved['version'],'html':body,'mutationId':str(uuid.uuid4())});self.assertEqual(status,200,'Whitespace-only save must preserve exact native snapshot')
                self.assertIn(hashlib.sha256(body.encode()).hexdigest(),self.fixture_command('inspect')['revisionHashes'])
            next_input['version']=saved['version']
            if os.environ.get('WEACT_NEXT_CMS_MUTATION_BROWSER')=='1':self.browser_check()
            self.fixture_command('revoke-edit');self.assertEqual(self.request('save',{**next_input,'mutationId':str(uuid.uuid4())})[0],403)
        finally:self.fixture_command('cleanup');self.fixture=None
    def browser_check(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            browser=pw.chromium.launch()
            try:
                for width in (375,1440):
                    context=browser.new_context(viewport={'width':width,'height':900})
                    context.add_cookies([{'name':self.fixture['cookieName'],'value':urllib.parse.quote(self.fixture['cookieValue'],safe=''),'url':BASE,'httpOnly':True,'sameSite':'Lax'}])
                    page=context.new_page();errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
                    self.assertEqual(page.goto(BASE+'/admin').status,200)
                    page.get_by_role('button',name='수정',exact=True).first.click()
                    page.locator('.ProseMirror').wait_for()
                    page.get_by_role('textbox',name='제목',exact=True).fill('브라우저 저장 '+str(width))
                    page.get_by_role('button',name='임시 저장',exact=True).click()
                    page.get_by_text('임시 저장했습니다.',exact=True).wait_for()
                    page.get_by_role('button',name='수정 이력',exact=True).click();page.get_by_role('region',name='수정 이력 목록').wait_for()
                    self.assertGreater(page.get_by_role('region',name='수정 이력 목록').get_by_role('listitem').count(),0)
                    self.assertFalse(page.evaluate('document.documentElement.scrollWidth > window.innerWidth'))
                    self.assertEqual(errors,[],'Browser runtime/hydration error')
                    page.reload();page.get_by_role('button',name='수정',exact=True).first.click()
                    page.locator('.ProseMirror').wait_for()
                    self.assertEqual(page.get_by_role('textbox',name='제목',exact=True).input_value(),'브라우저 저장 '+str(width))
                    concurrent=context.new_page();concurrent.goto(BASE+'/admin');concurrent.get_by_role('button',name='수정',exact=True).first.click();concurrent.locator('.ProseMirror').wait_for()
                    concurrent.get_by_role('textbox',name='제목',exact=True).fill('다른 창에서 저장 '+str(width));concurrent.get_by_role('button',name='임시 저장',exact=True).click();concurrent.get_by_text('임시 저장했습니다.',exact=True).wait_for()
                    page.get_by_role('textbox',name='제목',exact=True).fill('보존할 충돌 제목');page.locator('.ProseMirror').fill('보존할 충돌 본문')
                    with page.expect_response(lambda r:r.url.endswith('/api/cms/save')) as first_conflict:page.get_by_role('button',name='임시 저장',exact=True).click()
                    self.assertEqual(first_conflict.value.status,409);first_input=json.loads(first_conflict.value.request.post_data)
                    page.get_by_text('다른 곳에서 수정된 글입니다. 입력은 그대로 유지됩니다. 최신 글을 확인한 뒤 다시 저장해 주세요.',exact=True).wait_for()
                    self.assertEqual(page.get_by_role('textbox',name='제목',exact=True).input_value(),'보존할 충돌 제목');self.assertIn('보존할 충돌 본문',page.locator('.ProseMirror').inner_text())
                    page.once('dialog',lambda dialog:dialog.dismiss());page.get_by_role('button',name='목록으로',exact=True).click()
                    self.assertEqual(page.get_by_role('textbox',name='제목',exact=True).input_value(),'보존할 충돌 제목')
                    with page.expect_response(lambda r:r.url.endswith('/api/cms/save')) as retry:page.get_by_role('button',name='임시 저장',exact=True).click()
                    self.assertEqual(retry.value.status,409);self.assertEqual(json.loads(retry.value.request.post_data),first_input,'Retry preserves UUID and original version')
                    context.close()
            finally:browser.close()
if __name__=='__main__':unittest.main()
