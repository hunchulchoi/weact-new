"""Private CLI lifecycle ports; no database or Stage provisioning."""
import pathlib
import subprocess
import unittest

class PrivateProvision(unittest.TestCase):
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
