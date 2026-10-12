"""Offline browser fixtures for the actual client workspace, with no WordPress writes."""
import json
import pathlib
import subprocess
import unittest
import urllib.parse

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'wp-content/plugins/weact-core/assets'
HOME = 'http://weact.test/'
ADMIN = HOME + 'wp-admin/admin.php?page=weact-workspace'


class ClientWorkspaceUiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        php = r'''namespace Weact { class ClientPolicy { public static function isClient(){return true;} } } namespace { function current_user_can($cap){return true;}function esc_attr($text){return htmlspecialchars($text,ENT_QUOTES);}
        function rest_url($path){return 'http://weact.test/wp-json/'.$path;}function home_url($path){return 'http://weact.test/';}
        function wp_create_nonce($action){return 'offline-fixture';}require '/app/wp-content/plugins/weact-core/src/ClientWorkspace.php';\Weact\ClientWorkspace::render(); }'''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', str(ROOT)+':/app:ro', '-w', '/app',
                                 'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
                                 '-r', php], capture_output=True, text=True, timeout=30)
        if result.returncode:
            raise AssertionError('Offline workspace render failed: '+result.stderr)
        cls.html = '<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>body{margin:0;background:#f0f2ef}.screen-reader-text{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}' + (ASSETS/'client-workspace.css').read_text() + '</style></head><body>' + result.stdout + '<script src="/assets/vendor/tanstack-table-core.js"></script><script src="/assets/client-workspace.js"></script></body></html>'

    def setUp(self):
        self.playwright = sync_playwright().start()
        self.browser = self.playwright.chromium.launch(channel='chrome', headless=True)
        self.context = self.browser.new_context(viewport={'width':1440, 'height':1000})
        self.page = self.context.new_page()
        self.requests = []
        self.fail_grid = False
        self.resources = [
            {'id':'home','label':'홈','type':'landing','public_url':HOME,'operations':{'view':True}},
            {'id':'about','label':'위액트 소개','type':'page','public_url':HOME+'?view=about','edit_url':HOME+'wp-admin/post.php?post=3&action=edit','operations':{'view':True,'edit':False}},
            {'id':'adopt','label':'입양하기','type':'animals','public_url':HOME+'?view=adopt','management_url':HOME+'wp-admin/admin.php?page=weact-animals','operations':{'view':True,'edit':True}},
            {'id':'stories.rescue','label':'구조 소식','type':'collection','public_url':HOME+'?view=stories&tab=rescue','create_url':HOME+'wp-admin/post-new.php?post_type=weact_story','operations':{'view':True,'create':True,'edit':True}},
            {'id':'stories.press','label':'언론 보도','type':'collection','operations':{'view':False}},
            {'id':'stories.intro','label':'활동 소식 안내','type':'page','public_url':HOME+'?view=stories','edit_url':HOME+'wp-admin/post.php?post=4&action=edit','operations':{'view':True,'edit':True}},
        ]
        self.rows = [
            {'id':index,'title':'구조 소식 '+str(index),'label':'구조 소식','status':'publish',
             'modified_at':'2026-10-09 10:00:00','author':'담당자',
             'edit_url':HOME+'wp-admin/post.php?post='+str(index)+'&action=edit',
             'public_url':HOME+'?content=00000000-0000-4000-8000-'+str(index).zfill(12),
             'actions':{'view':True,'edit':True}} for index in range(1,6)
        ]
        self.rows[0]['title']='<img src=x onerror="window.fixtureXss=1"> 구조 소식 1'
        self.animals=[dict(self.rows[0],id='00000000-0000-4000-8000-000000000011',title='마루',label='개',status='published',protection_status='in_care',adoption_status='adopted',application_status='closed'),
                      dict(self.rows[1],id='00000000-0000-4000-8000-000000000012',title='다온',label='개',status='hidden',protection_status='in_care',adoption_status='available',application_status='open')]
        self.context.route('**/*', self.route)

    def tearDown(self):
        self.context.close()
        self.browser.close()
        self.playwright.stop()

    def route(self, route):
        parsed = urllib.parse.urlparse(route.request.url)
        if parsed.hostname != 'weact.test':
            route.abort()
        elif parsed.path.startswith('/assets/'):
            route.fulfill(status=200,content_type='application/javascript',body=(ASSETS/parsed.path.removeprefix('/assets/')).read_text())
        elif parsed.path.endswith('/manage/workspace'):
            data={'resources':self.resources,'dashboard':{'cards':[
                {'id':'adoption','label':'입양 현황','state':'ready','value':'5마리','description':'합성 검증 자료'},
                {'id':'donation','label':'후원 현황','state':'unconnected','value':0,'description':'승인된 수납 자료 연결 전'},
            ]},'timezone':'Asia/Seoul','generated_at':'2026-10-09T19:00:00+09:00'}
            route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
        elif parsed.path.endswith('/manage/cms-items'):
            params=urllib.parse.parse_qs(parsed.query,keep_blank_values=True)
            self.requests.append(params)
            if self.fail_grid:
                route.fulfill(status=403,content_type='application/json',body='{}')
                return
            rows=list(self.animals if params.get('resource')==['adopt'] else self.rows);q=params.get('q',[''])[0]
            if q:rows=[row for row in rows if q in row['title']]
            for key in ['adoption_status','protection_status','application_status']:
                value=params.get(key,[''])[0]
                if value:rows=[row for row in rows if row.get(key)==value]
            sort=params.get('sort',['modified_desc'])[0]
            if sort.startswith('title_'):rows.sort(key=lambda row:row['title'],reverse=sort.endswith('desc'))
            page=int(params.get('page',['1'])[0]);start=(page-1)*2
            data={'items':rows[start:start+2],'total':len(rows),'page':page,'per_page':2,'has_more':len(rows)>start+2}
            route.fulfill(status=200,content_type='application/json',body=json.dumps(data))
        else:
            route.fulfill(status=200,content_type='text/html',body=self.html)

    def open(self):
        self.page.goto(ADMIN,wait_until='domcontentloaded')
        expect(self.page.locator('#cw-resource-nav [data-resource="stories.rescue"]')).to_be_visible()

    def test_menu_mapping_readonly_fixed_page_and_unconnected_dashboard(self):
        self.open()
        self.assertEqual(self.page.locator('[data-resource="stories.press"]').count(),0)
        expect(self.page.locator('#cw-dashboard')).to_contain_text('미연동')
        donation=self.page.locator('.cw-dashboard-card').filter(has_text='후원 현황')
        self.assertEqual(donation.locator('.cw-metric').count(),0,'Unconnected funding is not zero revenue')
        self.page.locator('[data-resource="home"]').click()
        expect(self.page.locator('#cw-direct')).to_contain_text('고정된 홈페이지 구성')
        self.assertEqual(self.page.locator('#cw-direct a').count(),0)
        self.page.locator('[data-resource="about"]').click()
        expect(self.page.locator('#cw-resource-description')).to_contain_text('읽기 전용')
        self.assertEqual(self.page.locator('#cw-direct a').count(),0)
        self.page.locator('[data-resource="stories.intro"]').click()
        expect(self.page.locator('#cw-direct a')).to_have_text('여기 수정')
        expect(self.page.locator('#cw-grid')).to_be_hidden()

    def test_actual_tanstack_grid_pagination_history_filter_and_safe_text(self):
        self.open()
        self.page.locator('[data-resource="stories.rescue"]').click()
        rows=self.page.locator('#cw-table tbody tr');expect(rows).to_have_count(2)
        self.assertEqual(rows.first.get_attribute('data-id'),'1')
        self.assertEqual(rows.first.locator('img').count(),0)
        self.assertIsNone(self.page.evaluate('window.fixtureXss'))
        expect(self.page.locator('#cw-count')).to_have_text('전체 5건 · 현재 2건')
        self.page.locator('#cw-next').click();expect(rows.first).to_have_attribute('data-id','3')
        self.page.go_back();expect(rows.first).to_have_attribute('data-id','1')
        self.page.locator('#cw-q').fill('소식 5');self.page.locator('#cw-sort').select_option('title_asc')
        self.page.locator('#cw-filter button').click();expect(rows).to_have_count(1)
        expect(rows.first).to_have_attribute('data-id','5')
        self.assertEqual(self.requests[-1]['q'],['소식 5'])
        self.assertEqual(self.requests[-1]['sort'],['title_asc'])
        self.assertEqual(self.requests[-1]['page'],['1'])
        self.assertEqual(self.requests[-1]['resource'],['stories.rescue'])
        self.assertIn('cw_q=',self.page.url)

    def test_mobile_desktop_grid_and_failure_preserves_filters(self):
        self.open()
        self.page.locator('[data-resource="stories.rescue"]').click()
        expect(self.page.locator('#cw-table tbody tr')).to_have_count(2)
        for width in (375,1440):
            self.page.set_viewport_size({'width':width,'height':1000})
            self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        self.fail_grid=True
        self.page.locator('#cw-q').fill('권한 확인');self.page.locator('#cw-filter button').click()
        expect(self.page.locator('#cw-grid-state')).to_contain_text('조회 권한이 없습니다')
        expect(self.page.locator('#cw-table')).to_be_hidden()
        expect(self.page.locator('#cw-q')).to_have_value('권한 확인')
        expect(self.page.locator('#cw-retry')).to_be_visible()

    def test_animal_uuid_grid_separate_axes_and_dashboard_drilldown(self):
        self.page.goto(ADMIN+'&cw_resource=adopt&cw_adoption=adopted',wait_until='domcontentloaded')
        rows=self.page.locator('#cw-table tbody tr');expect(rows).to_have_count(1)
        expect(rows.first).to_have_attribute('data-id','00000000-0000-4000-8000-000000000011')
        self.assertEqual(self.page.locator('#cw-table th').all_text_contents(),['이름','종','보호 상태','입양 상태','신청 상태','공개 상태','수정일','작업'])
        expect(self.page.locator('#cw-count')).to_contain_text('조건: 입양 완료')
        self.assertEqual(self.requests[-1]['adoption_status'],['adopted'])
        self.assertEqual(self.requests[-1]['sort'],['modified_desc'])
        self.assertEqual(self.page.locator('#cw-status option').evaluate_all('(options)=>options.map(o=>o.value)'),['','draft','published','hidden'])
        self.assertEqual(self.page.locator('#cw-sort option').count(),1)
        self.page.set_viewport_size({'width':375,'height':1000})
        self.assertTrue(self.page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        self.page.locator('#cw-adoption').select_option('available');self.page.locator('#cw-filter button').click()
        expect(rows.first).to_have_attribute('data-id','00000000-0000-4000-8000-000000000012')
        expect(self.page.locator('#cw-count')).to_contain_text('조건: 입양 모집 중')


if __name__ == '__main__':
    unittest.main(verbosity=2)
