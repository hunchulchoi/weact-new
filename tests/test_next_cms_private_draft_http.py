"""Pinned synthetic Next HTTP ports; no Stage/account/DB/S3 operations."""
from tests import test_domain
import unittest
import json
import pathlib
import subprocess

class PrivateDraftHttp(unittest.TestCase):
    def test_fixed_owned_next_roundtrip(self):
        test_domain.DomainTests.run_php(self,'next-cms-private-draft-http.php','Private CMS draft HTTP ')

    def test_real_readonly_cli_main_optin_and_context_diagnostic(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        entry='/workspace/scripts/fixtures/next-cms-private-draft-http.php'
        base={'result':'FAIL','code':'SOURCE_UNAVAILABLE','actualHttpAcceptance':False,'cleanupVerified':False}
        cases=[({},base),({'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'yes'},base),
               ({'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'1'},base|{'diagnostic':{'phase':'entry','reason':'context','status':None}}),
               ({'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'1','WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL':'exec-ram',
                 'WEACT_NEXT_CMS_PRIVATE_FIXTURE':'1','WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN':'11111111-1111-4111-8111-111111111111',
                 'WEACT_NEXT_CMS_PRIVATE_NEXT_ORIGIN':'http://weact-cms-fixture-11111111-1111-4111-8111-111111111111-next:3000',
                 'WEACT_NEXT_CMS_PRIVATE_COOKIE_NAME':'SYNTHETIC_CREDENTIAL_CANARY','WEACT_NEXT_CMS_PRIVATE_COOKIE_VALUE':'SYNTHETIC_CREDENTIAL_CANARY',
                 'WEACT_NEXT_CMS_PRIVATE_ACTOR_ID':'7','WEACT_NEXT_CMS_PRIVATE_ROOT_ID':'10',
                 'WEACT_NEXT_CMS_PRIVATE_ROOT_PUBLIC_ID':'22222222-2222-4222-8222-222222222222',
                 'WEACT_NEXT_CMS_PRIVATE_SESSION_EXPIRES_AT':'9007199254740991'},
                base|{'diagnostic':{'phase':'context','reason':'context','status':None}})]
        for env,expected in cases:
            with self.subTest(diagnostics=env.get('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS'),context='WEACT_NEXT_CMS_PRIVATE_FIXTURE'in env):
                command=['docker','run','--rm','--network','none','--read-only','--user','33:33','--entrypoint','php',
                         '-v',str(root)+':/workspace:ro','-w','/workspace']
                for key,value in env.items():command+=['--env',key+'='+value]
                command+=['wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',entry]
                result=subprocess.run(command,capture_output=True,text=True,timeout=40)
                self.assertEqual(result.returncode,1)
                self.assertEqual(result.stderr,'')
                self.assertEqual(result.stdout,'WEACT_PRIVATE_DRAFT_HTTP_JSON='+json.dumps(expected,separators=(',',':'))+'\n')
                self.assertNotIn('SYNTHETIC_CREDENTIAL_CANARY',result.stdout)

if __name__=='__main__':
    unittest.main()
