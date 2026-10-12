"""Actual PHP permission/account markup and JS in an offline browser, without users/DB/email."""
import copy
import hashlib
import json
import pathlib
import subprocess
import unittest
import urllib.parse

from playwright.sync_api import expect, sync_playwright

ROOT=pathlib.Path(__file__).resolve().parents[1]
ASSETS=ROOT/'wp-content/plugins/weact-core/assets'
HOME='http://weact.test/'
CATALOG=[{'id':'home','label':'홈','type':'home'},{'id':'about','label':'위액트 소개','type':'page'},{'id':'stories.rescue','label':'구조 소식','type':'stories'}]
POLICY={'version':1,'resources':{'home':{'view':True,'create':False,'edit':False,'delete':False},'about':{'view':True,'create':False,'edit':False,'delete':False},'stories.rescue':{'view':True,'create':False,'edit':False,'delete':False}},'accounts':{'create':False,'delete':False},'donations':False}


class ClientPermissionsUiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html={}
        for mode in ['permissions','accounts']:
            result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-e','WEACT_ACCOUNTS_OFFLINE_RENDER='+mode,
                                   '-v',str(ROOT)+':/app:ro','-w','/app','wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
                                   'tests/php/client-accounts.php'],capture_output=True,text=True,timeout=30)
            if result.returncode:raise AssertionError(result.stderr)
            cls.html[mode]='<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>body{margin:0;background:#f0f2ef}'+(ASSETS/'client-permissions.css').read_text()+'</style></head><body>'+result.stdout+'<script src="/assets/client-permissions.js"></script></body></html>'

    def setUp(self):
        self.playwright=sync_playwright().start();self.browser=self.playwright.chromium.launch(channel='chrome',headless=True)
        self.context=self.browser.new_context(viewport={'width':1440,'height':1000});self.page=self.context.new_page();self.mode='permissions';self.payloads=[];self.fail=False
        self.clients=[{'id':2,'login':'client2','name':'<img src=x> 관리자','disabled':False,'can_disable':False,'policy':copy.deepcopy(POLICY),'etag':hashlib.sha256(b'fixture').hexdigest()},
                      {'id':3,'login':'client3','name':'관리자 3','disabled':False,'can_disable':True,'policy':copy.deepcopy(POLICY),'etag':hashlib.sha256(b'fixture2').hexdigest()}]
        self.ops={'create':True,'delete':True};self.context.route('**/*',self.route)

    def tearDown(self):self.context.close();self.browser.close();self.playwright.stop()

    def route(self,route):
        parsed=urllib.parse.urlparse(route.request.url)
        if parsed.hostname!='weact.test':route.abort();return
        if parsed.path=='/assets/client-permissions.js':route.fulfill(status=200,content_type='application/javascript',body=(ASSETS/'client-permissions.js').read_text());return
        if '/manage/' not in parsed.path:route.fulfill(status=200,content_type='text/html',body=self.html[self.mode]);return
        if route.request.method=='GET':
            if parsed.path.endswith('/client-permissions'):body={'resources':CATALOG,'clients':self.clients}
            else:body={'clients':[{key:value for key,value in client.items() if key not in ['policy','etag']} for client in self.clients],'operations':self.ops,'profiles':[{'id':'minimal','label':'최소 권한'}]}
            route.fulfill(status=200,content_type='application/json',body=json.dumps(body));return
        payload=route.request.post_data_json;self.payloads.append((route.request.method,parsed.path,payload))
        if self.fail:route.fulfill(status=403,content_type='application/json',body='{}');return
        if '/client-permissions/' in parsed.path:
            client=self.clients[0];client['policy']=payload['policy'];client['etag']=hashlib.sha256(b'changed').hexdigest();body=client
        elif route.request.method=='DELETE':self.clients[1]['disabled']=True;self.clients[1]['can_disable']=False;body=self.clients[1]
        else:body={'id':9,'login':payload['login'],'name':payload['display_name'],'disabled':False,'invitation_requested':True}
        route.fulfill(status=201 if parsed.path.endswith('/client-accounts') else 200,content_type='application/json',body=json.dumps(body))

    def open(self,mode='permissions'):
        self.mode=mode;self.page.goto(HOME+'wp-admin/admin.php?page=weact-client-'+mode,wait_until='domcontentloaded')
        expect(self.page.locator('#cp-policy' if mode=='permissions' else '#cp-accounts')).to_be_visible()

    def test_developer_matrix_na_summary_confirmation_and_server_payload(self):
        self.open();self.assertEqual(self.page.locator('img').count(),0)
        home=self.page.locator('#cp-matrix tbody tr').filter(has_text='홈');self.assertEqual(home.locator('input').count(),1)
        about=self.page.locator('#cp-matrix tbody tr').filter(has_text='위액트 소개');self.assertEqual(about.locator('input').count(),2)
        self.page.get_by_role('checkbox',name='구조 소식 수정',exact=True).check()
        expect(self.page.locator('#cp-policy-summary')).to_contain_text('구조 소식 · 수정 · 거부 → 허용')
        self.page.locator('#cp-policy-password').fill('confirm-password');self.page.locator('#cp-policy-confirm').check()
        self.page.locator('#cp-policy-form button[type="submit"]').click()
        expect(self.page.locator('#cp-message')).to_contain_text('저장했습니다')
        payload=self.payloads[-1][2];self.assertEqual(set(payload),{'policy','etag','current_password'})
        self.assertTrue(payload['policy']['resources']['stories.rescue']['edit']);self.assertFalse(payload['policy']['accounts']['create'])
        expect(self.page.locator('#cp-policy-password')).to_have_value('')
        for width in [375,1440]:self.page.set_viewport_size({'width':width,'height':1000});self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth<=innerWidth'))

    def test_failed_save_preserves_changed_permission_and_clears_secret(self):
        self.open();self.fail=True;self.page.get_by_role('checkbox',name='구조 소식 수정',exact=True).check()
        self.page.locator('#cp-policy-password').fill('confirm-password');self.page.locator('#cp-policy-confirm').check();self.page.locator('#cp-policy-form button[type="submit"]').click()
        expect(self.page.locator('#cp-message')).to_contain_text('비밀번호')
        expect(self.page.get_by_role('checkbox',name='구조 소식 수정',exact=True)).to_be_checked();expect(self.page.locator('#cp-policy-password')).to_have_value('')

    def test_delegate_account_operations_minimal_payload_and_soft_disable(self):
        self.open('accounts');self.assertEqual(self.page.locator('.cp-account-row button').count(),1)
        self.page.locator('#cp-login').fill('client-new');self.page.locator('#cp-email').fill('fixture@example.invalid');self.page.locator('#cp-name').fill('새 관리자');self.page.locator('#cp-create-password').fill('confirm-password')
        self.page.locator('#cp-create button[type="submit"]').click();expect(self.page.locator('#cp-message')).to_contain_text('최소 권한 계정을 생성')
        self.assertEqual(set(self.payloads[-1][2]),{'login','email','display_name','profile','current_password'});self.assertEqual(self.payloads[-1][2]['profile'],'minimal')
        self.page.locator('.cp-account-row button').click();expect(self.page.locator('#cp-disable')).to_be_visible()
        self.page.locator('#cp-disable-password').fill('confirm-password');self.page.locator('#cp-disable-confirm').check();self.page.locator('#cp-disable button[type="submit"]').click()
        expect(self.page.locator('#cp-message')).to_contain_text('글과 사진은 보존')
        self.assertEqual(self.payloads[-1][0],'DELETE');self.assertEqual(set(self.payloads[-1][2]),{'current_password'})
        self.ops={'create':False,'delete':True};self.page.locator('#cp-refresh').click();expect(self.page.locator('#cp-create')).to_be_hidden()


if __name__=='__main__':unittest.main(verbosity=2)
