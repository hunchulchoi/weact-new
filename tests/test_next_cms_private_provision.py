"""Private CLI lifecycle ports; no database or Stage provisioning."""
import pathlib
import json
import tempfile
import subprocess
import unittest

class PrivateProvision(unittest.TestCase):
    def test_pinned_core_adds_empty_cli_uri_before_mu_plugins(self):
        code = r'''
error_reporting(0);require '/usr/src/wordpress/wp-includes/load.php';
$_SERVER=['SCRIPT_FILENAME'=>'/workspace/scripts/fixtures/next-cms-private-provision.php','PHP_SELF'=>'/workspace/scripts/fixtures/next-cms-private-provision.php'];
wp_fix_server_vars();
$settings=file_get_contents('/usr/src/wordpress/wp-settings.php');
if($_SERVER['REQUEST_URI']!==''||array_key_exists('REQUEST_METHOD',$_SERVER)||array_key_exists('QUERY_STRING',$_SERVER)||strpos($settings,'wp_fix_server_vars();')>=strpos($settings,'wp_get_mu_plugins()'))exit(1);
echo 'Pinned core CLI URI normalization passed';
'''
        result = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            '-r',code], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, 'Pinned core CLI URI normalization passed')
        self.assertEqual(result.stderr, '')

    def test_fixed_private_cli_readonly_handoff(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php',
            '-v',str(root)+':/app:ro','-v',str(root)+':/workspace:ro','-w','/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/next-cms-private-provision.php'], capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn('Private CMS provisioning ',result.stdout)

    def test_actual_fixture_private_ram_session_envelope(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        code = r'''
ob_start();require '/app/tests/php/next-cms-write-pilot.php';ob_end_clean();
define('WEACT_PRIVATE_PROVISION_LIBRARY_ONLY',true);
require '/workspace/scripts/fixtures/next-cms-private-provision.php';
check(NextCmsWritePilotFixture::execute('setup')['result']==='PASS','RAM bridge fixture setup');
$issued=NextCmsWritePilotFixture::issueSession();
$method=new ReflectionMethod(NextCmsPrivateProvision::class,'sessionResult');
$run=getenv('WEACT_NEXT_CMS_WRITE_PILOT_RUN');$result=$method->invoke(null,$issued,$run);
check(array_keys($result)===['cookieName','cookieValue','expiresAt','actorId'],'private credential exact envelope');
check($result['actorId']===$issued['actor']&&$result['expiresAt']===$issued['expiresAt']&&$result['cookieName']===LOGGED_IN_COOKIE,'native issue fields retained');
check(wp_validate_auth_cookie($result['cookieValue'],'logged_in')===$issued['actor'],'actual fixture seal opened privately');
foreach(['actor','cookieName','expiresAt','sealedCookie','extra']as$key){$bad=$issued;switch($key){case'actor':$bad[$key]=7;break;case'cookieName':$bad[$key]='wordpress_logged_in_'.str_repeat('b',32);break;case'expiresAt':$bad[$key]=time()-1;break;case'sealedCookie':$bad[$key]='invalid';break;case'extra':$bad[$key]='private-canary';break;}$refused=false;try{$method->invoke(null,$bad,$run);}catch(Throwable $ignored){$refused=true;}check($refused,'malformed native RAM envelope refused');}
WP_Session_Tokens::get_instance($issued['actor'])->destroy_all();$refused=false;try{$method->invoke(null,$issued,$run);}catch(Throwable $ignored){$refused=true;}check($refused,'revoked actual session cannot be transported');
check(NextCmsWritePilotFixture::execute('cleanup')['result']==='PASS','owned RAM fixture cleanup');
unset($issued,$result);echo 'Private RAM bridge passed';
'''
        result = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php',
            '-v',str(root)+':/app:ro','-v',str(root)+':/workspace:ro','-w','/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            '-r',code], capture_output=True,text=True,timeout=30)
        # The PHP proof never emits a cookie, seal, token or private canary.
        self.assertEqual(result.returncode,0,'Private RAM bridge failed')
        self.assertEqual(result.stdout,'Private RAM bridge passed')
        self.assertNotIn('private-canary',result.stdout+result.stderr)

    def test_actual_main_safe_root_passthrough_and_rejection(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        run = 'a1421946-9047-4c01-b648-994433365967'
        owned = {'id':21,'publicId':'b1421946-9047-4c01-b648-994433365967'}
        with tempfile.TemporaryDirectory(prefix='weact-private-provision-main-', dir=root/'artifacts') as directory:
            fixtures=pathlib.Path(directory)
            for name,code in {
                'wp-load.php': "<?php namespace Weact {final class CmsPrivateFixtureReadonly{static function diagnostic():array{return json_decode(getenv('WEACT_SYNTHETIC_DIAGNOSTIC')?:'{\"stage\":\"readable\",\"reason\":\"verb\"}',true);}static function releaseForProvisioning():void{if(getenv('WEACT_SYNTHETIC_FAIL')==='release')throw new \\RuntimeException('private-canary');}}} namespace {set_exception_handler(function($e){echo 'private-canary';}); if(getenv('WEACT_SYNTHETIC_FAIL')==='bootstrap')throw new RuntimeException('private-canary'); function wp_get_environment_type(){return getenv('WEACT_SYNTHETIC_FAIL')==='context'?'production':'staging';} $_SERVER=array_merge(['SERVER_SOFTWARE'=>'','REQUEST_URI'=>''],$_SERVER);}",
                'wp-config.php':'<?php // synthetic config, no secrets',
                'wp-content/mu-plugins/next-cms-private-bootstrap.php':'<?php // synthetic port',
                'wp-content/plugins/weact-core/src/CmsPrivateFixtureReadonly.php':'<?php // synthetic port',
            }.items():
                path=fixtures/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_text(code)
            synthetic=fixtures/'fixture.php'
            synthetic.write_text("<?php if(getenv('WEACT_SYNTHETIC_FAIL')==='load')throw new RuntimeException('private-canary'); final class NextCmsWritePilotFixture {static function issueSession():array{return [];} static function execute(string $mode):array{if(getenv('WEACT_SYNTHETIC_FAIL')==='execute')throw new RuntimeException('private-canary');return json_decode(getenv('WEACT_SYNTHETIC_RECEIPT'),true,512,JSON_THROW_ON_ERROR);}}")
            fixtures.chmod(0o755)
            for path in fixtures.rglob('*'):
                path.chmod(0o755 if path.is_dir() else 0o644)
            def invoke(mode,receipt,extra=None):
                env={'WEACT_PROVISION_MAIN_TEST':'1','WEACT_SYNTHETIC_RECEIPT':json.dumps(receipt),
                    'WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE':mode,'WEACT_NEXT_CMS_PRIVATE_FIXTURE':'1',
                    'WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN':run,'WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN':'http://127.0.0.1:18082',
                    'WEACT_NEXT_CMS_BRIDGE_ENABLED':'1','WEACT_DATA_SCOPE':'weact-new','WEACT_WORKER_ENABLED':'0',
                    'WEACT_DEMO':'0','WEACT_SEARCH_HTTP_SERVE_ALLOW':'0','WEACT_NEXT_CMS_WRITE_SCOPE':'disabled',
                    'WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW':'1','WEACT_NEXT_CMS_DRAFT_PILOT_RUN':run,
                    'WEACT_NEXT_CMS_WRITE_PILOT_ALLOW':'1','WEACT_NEXT_CMS_WRITE_PILOT_RUN':run,'WEACT_STAGE_TEST_ALLOW':'1'}
                env.update(extra or {})
                args=['docker','run','--rm','--network','none','--read-only','--user','33:33','--entrypoint','php']
                for key,value in env.items():args+=['-e',key+'='+value]
                args+=['-v',str(root)+':/app:ro','-v',str(root)+':/workspace:ro',
                       '-v',str(fixtures)+':/var/www/html:ro',
                       '-v',str(synthetic)+':/workspace/scripts/fixtures/next-cms-write-pilot.php:ro',
                       'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
                       '/app/tests/php/next-cms-private-provision.php']
                result=subprocess.run(args,capture_output=True,text=True,timeout=30)
                self.assertEqual(result.stderr,'', result.stderr)
                self.assertNotIn('private-canary',result.stdout)
                prefix='WEACT_PRIVATE_PROVISION_JSON='
                self.assertTrue(result.stdout.startswith(prefix))
                return result.returncode,json.loads(result.stdout[len(prefix):])
            for mode in ('setup','inspect'):
                receipt={'run':run,'mode':mode,'result':'PASS','httpValidated':False,'root':owned}
                with self.subTest(mode=mode):
                    code,emitted=invoke(mode,receipt)
                    self.assertEqual(code,0)
                    self.assertEqual(emitted,receipt)
            cases=[('setup','FAIL',owned),('inspect','FAIL',owned),('cleanup','PASS',owned),
                   ('setup','PASS',{'id':True,'publicId':owned['publicId']}),
                   ('setup','PASS',{'id':0,'publicId':owned['publicId']}),
                   ('inspect','PASS',{'id':9007199254740992,'publicId':owned['publicId']}),
                   ('inspect','PASS',{'id':'21','publicId':owned['publicId']}),
                   ('setup','PASS',{'id':21,'publicId':owned['publicId'].upper()}),
                   ('setup','PASS',{'id':21,'publicId':owned['publicId'].replace('-4c01-','-5c01-')}),
                   ('setup','PASS',{'id':21,'publicId':owned['publicId'],'cookie':'private-canary'}),
                   ('setup','PASS',None)]
            for mode,status,pair in cases:
                with self.subTest(mode=mode,status=status,pair=pair):
                    code,emitted=invoke(mode,{'run':run,'mode':mode,'result':status,'httpValidated':False,'root':pair})
                    self.assertEqual(code,1)
                    self.assertEqual(emitted,{'result':'FAIL','code':'SOURCE_UNAVAILABLE','httpValidated':False})
            for mode,status in [('setup','PASS'),('inspect','PASS'),('cleanup','PASS'),('inspect','FAIL')]:
                receipt={'run':run,'mode':mode,'result':status,'httpValidated':False}
                code,emitted=invoke(mode,receipt)
                self.assertEqual(code,0 if status=='PASS' else 1)
                self.assertEqual(emitted,receipt)
                self.assertNotIn('root',emitted)

            base={'result':'FAIL','code':'SOURCE_UNAVAILABLE','httpValidated':False}
            guard={'stage':'readable','reason':'verb'}
            for cause,phase in [('bootstrap','bootstrap'),('context','post-bootstrap-context'),('release','readonly-release'),('load','fixture-load'),('execute','fixture-execute')]:
                code,emitted=invoke('inspect',{}, {'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'1','WEACT_SYNTHETIC_FAIL':cause})
                self.assertEqual(code,1)
                self.assertEqual(emitted,base|{'diagnostic':{'phase':phase,'readonly':guard}})
            code,emitted=invoke('inspect',{}, {'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'1'})
            self.assertEqual(code,1)
            self.assertEqual(emitted,base|{'diagnostic':{'phase':'result-validation','readonly':guard}})
            code,emitted=invoke('issue_session',{}, {'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'1','WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL':'exec-ram'})
            self.assertEqual(code,1)
            self.assertEqual(emitted,base|{'diagnostic':{'phase':'session-validation','readonly':guard}})
            for invalid in [None, {}, {'stage':'private-canary','reason':'verb'}, {'stage':'readable','reason':'verb','sql':'private-canary'}]:
                code,emitted=invoke('inspect',{}, {'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'1','WEACT_SYNTHETIC_DIAGNOSTIC':json.dumps(invalid)})
                self.assertEqual(code,1);self.assertEqual(emitted,base)

    def test_direct_cli_never_issues_without_private_channel(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        for channel in (None,'','stdout','exec-ram-extra'):
            with self.subTest(channel=channel):
                args=['docker','run','--rm','--network','none','--entrypoint','php',
                    '-e','WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE=issue_session']
                if channel is not None:
                    args+=['-e','WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL='+channel]
                args+=['-v',str(root)+':/workspace:ro',
                    'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
                    '/workspace/scripts/fixtures/next-cms-private-provision.php']
                result=subprocess.run(args,capture_output=True,text=True,timeout=30)
                self.assertEqual(result.returncode,1)
                self.assertEqual(result.stdout,'WEACT_PRIVATE_PROVISION_JSON={"result":"FAIL","code":"SOURCE_UNAVAILABLE","httpValidated":false}\n')
                self.assertEqual(result.stderr,'')


    def test_diagnostics_opt_in_actual_main_context_failure_is_fixed(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        for flag in (None, '0', '1', 'true', ''):
            args=['docker','run','--rm','--network','none','--read-only','--user','33:33','--entrypoint','php']
            if flag is not None:args+=['-e','WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS='+flag]
            args+=['-v',str(root)+':/workspace:ro',
                'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
                '/workspace/scripts/fixtures/next-cms-private-provision.php']
            result=subprocess.run(args,capture_output=True,text=True,timeout=30)
            self.assertEqual(result.returncode,1);self.assertEqual(result.stderr,'')
            row=json.loads(result.stdout.removeprefix('WEACT_PRIVATE_PROVISION_JSON='))
            expected={'result':'FAIL','code':'SOURCE_UNAVAILABLE','httpValidated':False}
            if flag=='1':expected['diagnostic']={'phase':'entry-context'}
            self.assertEqual(row,expected)
