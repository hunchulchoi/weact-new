"""Owned client-home browser checks; stage writes need dedicated opt-in only."""
import json,os,pathlib,re,subprocess,unittest,uuid
ROOT=pathlib.Path(__file__).resolve().parents[1]
MARKER='CLIENT_HOME_FIXTURE '

def _parse_fixture_output(output, expected_run):
    lines=[line for line in output.splitlines() if line.startswith(MARKER)]
    if len(lines)!=1:raise AssertionError('Client home fixture identity invalid')
    try:data=json.loads(lines[0][len(MARKER):])
    except Exception as exc:raise AssertionError('Client home fixture identity invalid') from exc
    if not isinstance(data,dict) or data.get('run_id')!=expected_run or not isinstance(data.get('fixture_tag'),str):
        raise AssertionError('Client home fixture identity invalid')
    return data

class ClientHomeBrowserContractTests(unittest.TestCase):
    def test_fixture_marker_parses(self):
        run=str(uuid.uuid4())
        data={'run_id':run,'fixture_tag':'client-home-x','home_id':1,'title':'t','excerpt':'e'}
        self.assertEqual(_parse_fixture_output(MARKER+json.dumps(data),run),data)
        with self.assertRaisesRegex(AssertionError,'^Client home fixture identity invalid$'):
            _parse_fixture_output('no-marker',run)

class ClientHomeBrowserTests(unittest.TestCase):
    def test_public_home_shows_fixture_cms_copy(self):
        if os.getenv('WEACT_STAGE_TEST_ALLOW')!='1' or os.getenv('WEACT_CLIENT_HOME_TEST_ALLOW')!='1':
            self.skipTest('Client home browser writes need root serialized dedicated opt-in')
        from playwright.sync_api import expect,sync_playwright
        runtime=ROOT/'.env.runtime'
        self.assertTrue(runtime.is_file(),'Client home test runtime unavailable')
        ports=[line.split('=',1)[1] for line in runtime.read_text().splitlines() if line.startswith('WEBPORT=')]
        self.assertEqual(len(ports),1,'Client home loopback port unavailable')
        base='http://localhost:'+ports[0]
        run=str(uuid.uuid4())
        command=['docker','compose','--env-file','.env','--env-file','.env.runtime',
                 'run','--rm','-T','--no-deps','--user','33:33',
                 '-v',str(ROOT)+':/workspace:ro','-e','WEACT_STAGE_TEST_ALLOW=1',
                 '-e','WEACT_CLIENT_HOME_TEST_ALLOW=1','-e','WEACT_TEST_RUN_ID='+run]
        def fixture(mode):
            result=subprocess.run(command+['-e','WEACT_TEST_MODE='+mode,'wpcli','eval-file',
                '/workspace/scripts/fixtures/client-home.php'],cwd=ROOT,capture_output=True,text=True,timeout=180)
            if result.returncode!=0:raise AssertionError('Client home fixture '+mode+' failed')
            return result.stdout
        try:
            data=_parse_fixture_output(fixture('setup'),run)
            fixture('verify')
            with sync_playwright() as playwright:
                browser=playwright.chromium.launch(channel='chrome',headless=True)
                page=browser.new_page(viewport={'width':1280,'height':900})
                page.goto(base+'/',wait_until='domcontentloaded')
                tag=data['fixture_tag']
                title=page.locator('#hero-title')
                expect(title).to_contain_text(tag)
                expect(title).to_contain_text('제목')
                expect(page.locator('.hero-copy p')).to_contain_text('요약')
                expect(page.locator('.home-cms-body')).to_contain_text(tag+' body')
                expect(page.locator('.hero-credit')).to_have_count(0)
                expect(page.locator('.brand-logo')).to_have_attribute('src',re.compile('logo_c\\.svg'))
                body=page.content()
                self.assertNotIn('hero-synthetic',body)
                self.assertNotIn('디자인 시안용 합성',body)
                browser.close()
            fixture('verify')
        finally:
            try:fixture('cleanup')
            except Exception:pass
