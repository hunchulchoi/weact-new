"""CP97 owned native CLI bulk qualification; root serializes actual opt-in runs."""
import copy
import json
import os
import pathlib
import re
import subprocess
import tempfile
import time
import unittest
import uuid
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_CMS_BULK_JSON='
TABLES = {'animals', 'animal_state_events', 'animal_media', 'animal_content', 'external_links',
          'upload_sessions', 'source_records', 'media_assets', 'media_variants'}
RESIDUAL = {'users':0, 'posts':0, 'revisions':0, 'projections':0, 'sessions':0, 'journals':0}
EXPECTED = {
    'setup': {'fixtureCount': 1, 'posts': 4, 'drafts': 2, 'published': 2, 'sessions': 3},
    'verify': {'fixtureBulkWrites': 4, 'replayDml': 0, 'conflicts': 4, 'published': 2, 'private': 2,
               'disabledDenied': True, 'transactionClosed': True},
    'inspect': {'targets': None, 'transactionClosed': True},
    'cleanup': {'residual': RESIDUAL, 'transactionClosed': True},
}


def owned_run(run):
    if not isinstance(run, str) or not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}', run):
        raise AssertionError('Owned bulk fixture protocol rejected')
    return run


def fixture_output(raw, run, mode):
    try:
        owned_run(run)
        if mode not in EXPECTED or not isinstance(raw, str) or len(raw.encode()) > 65536: raise ValueError()
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1: raise ValueError()
        def pairs(items):
            result = {}
            for key, value in items:
                if key in result: raise ValueError()
                result[key] = value
            return result
        value = json.loads(lines[0], object_pairs_hook=pairs)
        if (not isinstance(value, dict) or set(value) != {'run', 'mode', 'result', 'phase', 'customer', 'customerContent'} | set(EXPECTED[mode])
                or value['run'] != run or value['mode'] != mode or value['result'] != 'PASS' or value['phase'] != mode): raise ValueError()
        for key, expected in EXPECTED[mode].items():
            if mode=='inspect' and key=='targets': continue
            if type(value[key]) is not type(expected) or value[key] != expected: raise ValueError()
        if mode=='inspect':
            targets=value['targets']
            if not isinstance(targets,list) or len(targets)!=4: raise ValueError()
            for index,item in enumerate(targets):
                if (not isinstance(item,dict) or set(item)!={'id','version','title','status'}
                    or not isinstance(item['id'],str) or not re.fullmatch(r'wp:[1-9][0-9]{0,14}',item['id'])
                    or not isinstance(item['version'],str) or not re.fullmatch('sha256:[a-f0-9]{64}',item['version'])
                    or item['title']!='nextcms_bulk_'+run.replace('-','')+' '+str(index+1)
                    or item['status'] not in ('draft','publish','private')): raise ValueError()
            if len({item['id'] for item in targets})!=4: raise ValueError()
        if mode == 'cleanup' and any(type(n) is not int for n in value['residual'].values()): raise ValueError()
        if not isinstance(value['customer'], dict) or set(value['customer']) != TABLES: raise ValueError()
        for item in list(value['customer'].values())+[value['customerContent']]:
            if (not isinstance(item, dict) or set(item) != {'count', 'sha256'} or type(item['count']) is not int or item['count'] < 0
                    or not isinstance(item['sha256'], str) or not re.fullmatch('[a-f0-9]{64}', item['sha256'])): raise ValueError()
        return value
    except Exception: raise AssertionError('Owned bulk fixture protocol rejected') from None


def operation(mode, run):
    owned_run(run)
    if mode not in EXPECTED or not all(os.getenv(key) == '1' for key in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_CMS_BULK_TEST_ALLOW')):
        raise AssertionError('Owned bulk transport refused')
    args = ['docker', 'compose', '--env-file', os.getenv('WEACT_NEXT_CMS_BULK_ENV_FILE', '.env'),
            '--env-file', os.getenv('WEACT_NEXT_CMS_BULK_RUNTIME_ENV_FILE', '.env.runtime'),
            'run', '--rm', '-T', '--no-deps', '--user', '33:33', '-v', str(ROOT)+':/workspace:ro',
            '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_BULK_TEST_ALLOW=1',
            '-e', 'WEACT_NEXT_CMS_BULK_RUN='+run, '-e', 'WEACT_NEXT_CMS_BULK_MODE='+mode,
            'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-bulk-publication.php";']
    try:
        result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=180)
        if result.returncode != 0: raise ValueError()
        return fixture_output(result.stdout, run, mode)
    except Exception: raise AssertionError('Owned bulk operation failed: '+mode) from None


def qualification(run, call, path):
    owned_run(run)
    if path.exists(): raise AssertionError('Owned bulk proof already exists')
    proof = {'checkpoint': 'cp97', 'run': run, 'result': 'FAIL', 'phase': 'setup', 'cleanup': None,
             'customerConserved': False, 'nativeCLIOnly': True, 'httpValidated': False,
             'customerWrites': 0, 's3Writes': 0, 'ddlWrites': 0, 'unmarkedPartialUserRecovery': False, 'fixtureAccountWrites': None, 'fixturePostCreates': None, 'fixtureBulkWrites': None}
    start = time.monotonic(); baseline = None; failure = None
    def persist():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as output:
            json.dump(proof, output, sort_keys=True); temporary = pathlib.Path(output.name)
        temporary.chmod(0o600); temporary.replace(path)
    persist()
    try:
        setup = call('setup', run); baseline = {'domain':setup['customer'],'content':setup['customerContent']}; proof['customerBefore'] = baseline; proof['fixtureAccountWrites'] = 1; proof['fixturePostCreates'] = 4
        proof['phase'] = 'verify'; persist()
        verified = call('verify', run)
        if {'domain':verified['customer'],'content':verified['customerContent']} != baseline: raise AssertionError()
        for key in EXPECTED['verify']: proof[key] = verified[key]
    except BaseException: failure = proof['phase']
    finally:
        try:
            cleaned = call('cleanup', run); proof['cleanup'] = cleaned['residual']; proof['customerAfterCleanup'] = {'domain':cleaned['customer'],'content':cleaned['customerContent']}
            if cleaned['residual'] != RESIDUAL or (baseline is not None and proof['customerAfterCleanup'] != baseline): raise AssertionError()
            proof['customerConserved'] = baseline is not None
        except BaseException:
            proof['cleanupFailed'] = True
            if failure is None: failure = 'cleanup'
        proof['phase'] = failure or 'complete'; proof['elapsedSeconds'] = round(time.monotonic()-start, 3)
        if failure is None: proof['result'] = 'PASS'
        persist()
    if failure is not None: raise AssertionError('Owned bulk qualification failed: '+failure) from None
    return proof


class BulkProtocol(unittest.TestCase):
    def sample(self, run, mode):
        value={'run': run, 'mode': mode, 'result': 'PASS', 'phase': mode,
                'customer': {table: {'count': 0, 'sha256': 'a'*64} for table in TABLES}, 'customerContent': {'count':0,'sha256':'a'*64},
                **copy.deepcopy(EXPECTED[mode])}
        if mode=='inspect':value['targets']=[{'id':'wp:'+str(i+1),'version':'sha256:'+'a'*64,'title':'nextcms_bulk_'+run.replace('-','')+' '+str(i+1),'status':'draft' if i<2 else 'publish'} for i in range(4)]
        return value

    def test_exact_safe_protocol(self):
        run = str(uuid.uuid4())
        for mode in EXPECTED:
            value = self.sample(run, mode)
            self.assertEqual(fixture_output(MARKER+json.dumps(value), run, mode), value)

    def test_unknown_duplicate_foreign_and_private_fields_rejected(self):
        run = str(uuid.uuid4()); value = self.sample(run, 'verify')
        invalid = ['', MARKER+'{}', (MARKER+json.dumps(value)+'\n')*2,
                   MARKER+json.dumps(value)[:-1]+',"run":"'+run+'"}']
        for key, replacement in [('run', str(uuid.uuid4())), ('phase', 'PRIVATE_SQL'), ('fixtureBulkWrites', True),
                                 ('disabledDenied', False), ('cookie', 'PRIVATE_COOKIE')]:
            bad = copy.deepcopy(value); bad[key] = replacement; invalid.append(MARKER+json.dumps(bad))
        for raw in invalid:
            with self.assertRaisesRegex(AssertionError, '^Owned bulk fixture protocol rejected$'):
                fixture_output(raw, run, 'verify')

    def test_customer_and_residual_proofs_are_exact(self):
        run = str(uuid.uuid4()); value = self.sample(run, 'cleanup')
        for kind in ('hash', 'table', 'count', 'residue', 'boolzero'):
            bad = copy.deepcopy(value)
            if kind == 'hash': bad['customer']['animals']['sha256'] = 'private'
            elif kind == 'table': bad['customer']['unknown'] = {'count': 0, 'sha256': 'a'*64}
            elif kind == 'count': bad['customer']['animals']['count'] = False
            elif kind == 'residue': bad['residual']['users'] = 1
            else: bad['residual']['sessions'] = False
            with self.assertRaisesRegex(AssertionError, '^Owned bulk fixture protocol rejected$'):
                fixture_output(MARKER+json.dumps(bad), run, 'cleanup')

    def test_uuid_and_body_limits_are_fail_closed(self):
        run = str(uuid.uuid4()); raw = MARKER+json.dumps(self.sample(run, 'setup'))
        for invalid in (None, run.upper(), str(uuid.uuid1()), 'invalid'):
            with self.assertRaises(AssertionError): fixture_output(raw, invalid, 'setup')
        with self.assertRaises(AssertionError): fixture_output(raw+' '*65536, run, 'setup')

    def test_native_qualification_success_and_no_http_claims(self):
        run = str(uuid.uuid4()); calls = []
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory)/'proof.json'
            def call(mode, supplied): calls.append(mode); return self.sample(supplied, mode)
            proof = qualification(run, call, path)
            self.assertEqual(calls, ['setup', 'verify', 'cleanup'])
            self.assertEqual(proof['result'], 'PASS'); self.assertEqual(proof['cleanup'], RESIDUAL)
            self.assertTrue(proof['customerConserved']); self.assertTrue(proof['nativeCLIOnly'])
            self.assertFalse(proof['httpValidated']); self.assertEqual(proof['s3Writes'], 0)
            self.assertFalse(proof['unmarkedPartialUserRecovery'])
            self.assertEqual(proof, json.loads(path.read_text()))
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)

    def test_interruptions_keep_durable_fail_and_attempt_cleanup(self):
        for broken in ('setup', 'verify', 'cleanup'):
            run = str(uuid.uuid4()); calls = []
            with tempfile.TemporaryDirectory() as directory:
                path = pathlib.Path(directory)/'proof.json'
                def call(mode, supplied):
                    calls.append(mode)
                    self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')
                    if mode == broken: raise KeyboardInterrupt()
                    return self.sample(supplied, mode)
                with self.assertRaisesRegex(AssertionError, '^Owned bulk qualification failed: '+broken+'$'):
                    qualification(run, call, path)
                self.assertIn('cleanup', calls); self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')

    def test_customer_changes_and_existing_journal_refused(self):
        run = str(uuid.uuid4())
        for changed in ('verify', 'cleanup'):
            with tempfile.TemporaryDirectory() as directory:
                path = pathlib.Path(directory)/'proof.json'
                def call(mode, supplied):
                    value = self.sample(supplied, mode)
                    if mode == changed: value['customer']['animals']['sha256'] = 'b'*64
                    return value
                with self.assertRaises(AssertionError): qualification(run, call, path)
                self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')
                with self.assertRaisesRegex(AssertionError, 'already exists'):
                    qualification(run, lambda *_: self.fail('Must not execute'), path)

    def test_transport_optins_and_safe_failure(self):
        run = str(uuid.uuid4())
        with patch.dict(os.environ, {}, clear=True), patch.object(subprocess, 'run') as invoke:
            with self.assertRaisesRegex(AssertionError, '^Owned bulk transport refused$'): operation('setup', run)
            invoke.assert_not_called()
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1', 'WEACT_NEXT_CMS_BULK_TEST_ALLOW': '1'}), patch.object(subprocess, 'run') as invoke:
            invoke.return_value.returncode = 1; invoke.return_value.stdout = 'PRIVATE_COOKIE'; invoke.return_value.stderr = 'PRIVATE_SQL'
            with self.assertRaisesRegex(AssertionError, '^Owned bulk operation failed: setup$'): operation('setup', run)
            args = invoke.call_args.args[0]; self.assertIn('--no-deps', args); self.assertIn('33:33', args)
            self.assertIn('WEACT_NEXT_CMS_BULK_RUN='+run, args); self.assertNotIn('up', args)

    def test_partial_failure_does_not_claim_unknown_fixture_writes_zero(self):
        run = str(uuid.uuid4())
        for broken in ('setup', 'verify'):
            with tempfile.TemporaryDirectory() as directory:
                path = pathlib.Path(directory)/'proof.json'
                def call(mode, supplied):
                    if mode == broken: raise RuntimeError('Private fixture cause')
                    return self.sample(supplied, mode)
                with self.assertRaisesRegex(AssertionError, '^Owned bulk qualification failed: '+broken+'$'):
                    qualification(run, call, path)
                proof = json.loads(path.read_text())
                self.assertIsNone(proof['fixtureBulkWrites'])
                self.assertEqual(proof['fixtureAccountWrites'], 1 if broken == 'verify' else None)
                self.assertNotIn('Private fixture cause', path.read_text())

    def test_real_fixture_cookie_seal_roundtrip_and_foreign_run_rejection(self):
        # Exercise actual fixture cryptography with fixed synthetic salt/cookie,
        # deliberately fail scope before any fixture account/DB operation.
        source = '''
define('LOGGED_IN_COOKIE','synthetic_cookie');
function wp_set_current_user($id) {}
function wp_salt($scheme) {return 'synthetic-offline-salt-no-credentials';}
class FixtureDB {function suppress_errors($v){return false;}function hide_errors(){return false;}function show_errors($v){}}
$GLOBALS['wpdb']=new FixtureDB();putenv('WEACT_NEXT_CMS_BULK_RUN');
require '/app/scripts/fixtures/next-cms-bulk-publication.php';
$property=new ReflectionProperty(NextCmsBulkPublicationFixture::class,'run');
$property->setValue(null,'12345678-1234-4234-8234-123456789abc');
$seal=new ReflectionMethod(NextCmsBulkPublicationFixture::class,'seal');
$open=new ReflectionMethod(NextCmsBulkPublicationFixture::class,'unseal');
$cookie='synthetic-native-cookie-no-secret';$sealed=$seal->invoke(null,$cookie);
if(str_contains($sealed,$cookie)||$open->invoke(null,$sealed)!==$cookie)exit(1);
$raw=base64_decode($sealed,true);$raw[12]=chr(ord($raw[12])^1);
try{$open->invoke(null,base64_encode($raw));exit(2);}catch(RuntimeException $expected){}
$property->setValue(null,'22345678-1234-4234-8234-123456789abc');
try{$open->invoke(null,$sealed);exit(3);}catch(RuntimeException $expected){}
echo 'Owned seal assertions passed';
'''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', str(ROOT)+':/app:ro', '-w', '/app',
                                 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
                                 '-r', source], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, 'Offline fixture seal contract failed')
        self.assertIn('Owned seal assertions passed', result.stdout)

    def test_actual_fixture_owned_actor_and_grant_protocol_without_database(self):
        source = r'''
define('LOGGED_IN_COOKIE','synthetic_cookie');
function wp_set_current_user($id) {} function clean_user_cache($id) {} function wp_cache_delete($id,$group) {}
class WP_User {public $ID=7,$user_email,$user_login,$roles=['weact_client'];}
$GLOBALS['owner']=new WP_User();$GLOBALS['marked']=true;
function get_user_by($key,$value){return$GLOBALS['owner'];} function get_userdata($id){return$GLOBALS['owner'];}
function get_user_meta($id,$key,$single){return$GLOBALS['marked']?['12345678-1234-4234-8234-123456789abc']:[];}
class FixtureDB {public $last_error='';public $usermeta='weactnew_usermeta';public $posts='weactnew_posts';public $prefix='weactnew_';
 function suppress_errors($v){return false;}function hide_errors(){return false;}function show_errors($v){}
 function prepare($q,...$a){return$q;}function get_var($q){return str_contains($q,'media_assets')?'0':'1';}}
$GLOBALS['wpdb']=new FixtureDB();putenv('WEACT_NEXT_CMS_BULK_RUN');
require '/app/scripts/fixtures/next-cms-bulk-publication.php';
$class=NextCmsBulkPublicationFixture::class;$run='12345678-1234-4234-8234-123456789abc';$login='nextcms_bulk_'.str_replace('-','',$run);
foreach(['run'=>$run,'login'=>$login,'mode'=>'verify']as$k=>$v)(new ReflectionProperty($class,$k))->setValue(null,$v);
$owner=$GLOBALS['owner'];$owner->user_email=$login.'@example.invalid';$owner->user_login=$login;$state=['actor'=>7,'expiresAt'=>time()+1800];
$user=new ReflectionMethod($class,'user');if($user->invoke(null,$state)!==$owner)exit(1);
$grants=(new ReflectionMethod($class,'grants'))->invoke(null,$state);
if(count($grants)!==2||$grants['_weact_next_cms_fixture_lifecycle_grant']['run']!==$run||$grants['_weact_next_cms_fixture_visibility_grant']['actions']!==['private','editPrivate'])exit(2);
foreach(['foreign-login','foreign-email','foreign-role','unmarked','foreign-actor']as$case){$owner->user_login=$login;$owner->user_email=$login.'@example.invalid';$owner->roles=['weact_client'];$GLOBALS['marked']=true;$state['actor']=7;
 if($case==='foreign-login')$owner->user_login='customer';if($case==='foreign-email')$owner->user_email='customer@example.invalid';if($case==='foreign-role')$owner->roles=['administrator'];if($case==='unmarked')$GLOBALS['marked']=false;if($case==='foreign-actor')$state['actor']=8;
 try{$user->invoke(null,$state);exit(3);}catch(RuntimeException $expected){}}
echo 'Owned actor and grant assertions passed';
'''
        result = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(ROOT)+':/app:ro','-w','/app',
             'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','-r',source],capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,'Offline fixture ownership behavior failed')
        self.assertIn('Owned actor and grant assertions passed',result.stdout)

    def test_scope_has_no_storage_ddl_or_cookie_stdout(self):
        source=(ROOT/'scripts/fixtures/next-cms-bulk-publication.php').read_text()
        for token in ('WEACT_STAGE_TEST_ALLOW','WEACT_NEXT_CMS_BULK_TEST_ALLOW','stage.devfor.link',"originalScope==='disabled'","WEACT_WORKER_ENABLED')==='0'",'self::posts','self::customerContent','self::seal',"if(self::$mode==='verify')putenv('WEACT_NEXT_CMS_WRITE_SCOPE=fixture')",'CmsMutation::save','CmsMutation::visibility','FOR UPDATE','destroy_all'):
            self.assertIn(token,source)
        for token in ('new Storage','CREATE TABLE','ALTER TABLE','DROP TABLE',"'cookieValue'=>","'cookieName'=>","'cookies'=>"):
            self.assertNotIn(token,source)

    def test_customer_content_change_keeps_fail_proof(self):
        run=str(uuid.uuid4())
        with tempfile.TemporaryDirectory() as directory:
            path=pathlib.Path(directory)/'proof.json'
            def call(mode,supplied):
                value=self.sample(supplied,mode)
                if mode=='cleanup':value['customerContent']['sha256']='b'*64
                return value
            with self.assertRaises(AssertionError):qualification(run,call,path)
            self.assertEqual(json.loads(path.read_text())['result'],'FAIL')

    def test_inspect_refuses_private_foreign_or_duplicate_target_identity(self):
        run=str(uuid.uuid4())
        for kind in ('duplicate','foreign-title','unsafe-id','private-field','version'):
            value=self.sample(run,'inspect')
            if kind=='duplicate':value['targets'][1]['id']=value['targets'][0]['id']
            elif kind=='foreign-title':value['targets'][0]['title']='Customer title'
            elif kind=='unsafe-id':value['targets'][0]['id']='wp:01'
            elif kind=='private-field':value['targets'][0]['cookie']='PRIVATE_COOKIE'
            else:value['targets'][0]['version']='bad'
            with self.assertRaises(AssertionError):fixture_output(MARKER+json.dumps(value),run,'inspect')


class BulkStage(unittest.TestCase):
    def test_owned_native_bulk_write(self):
        if not all(os.getenv(key) == '1' for key in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_CMS_BULK_TEST_ALLOW')):
            self.skipTest('Root serialized native bulk opt-in required')
        run = owned_run(os.getenv('WEACT_NEXT_CMS_BULK_RUN'))
        qualification(run, operation, ROOT/'artifacts'/('next-cms-cp97-bulk-'+run+'-proof.json'))


if __name__ == '__main__': unittest.main(verbosity=2)
