"""CP105 isolated demo provisioning. No real client identities or HTTP claims."""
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
MARKER = 'WEACT_DEMO_PILOT_JSON='
TABLES = {'animals', 'animal_state_events', 'animal_media', 'animal_content', 'external_links',
          'upload_sessions', 'source_records', 'media_assets', 'media_variants'}
RESIDUAL = dict.fromkeys(('users', 'posts', 'revisions', 'projections', 'sessions', 'journals'), 0)
EXPECTED = {'setup': {'accounts': 2, 'posts': 4, 'sessions': 2, 'fixtureMetadataRows': {'userMeta': 0, 'postMeta': 0, 'projections': 0}, 'transactionClosed': True},
            'verify': {'isolatedActors': 2, 'visiblePerActor': 2, 'otherActorDenied': True,
                       'expiredScopeDenied': True, 'domainDenied': True, 'managementDenied': True,
                       'writeOperationsDisabled': True, 'fixtureUnchanged': True, 'fixtureScopeMetadataWrites': 4, 'transactionClosed': True},
            'session': {'sessions': []}, 'cleanup': {'residual': RESIDUAL, 'transactionClosed': True}}


def owned_run(run):
    if not isinstance(run, str) or not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}', run):
        raise AssertionError('Owned demo pilot fixture protocol rejected')
    return run


def fixture_output(raw, run, mode):
    try:
        owned_run(run)
        if mode not in EXPECTED or not isinstance(raw, str) or len(raw.encode()) > 65536: raise ValueError()
        lines = [l[len(MARKER):] for l in raw.splitlines() if l.startswith(MARKER)]
        if len(lines) != 1: raise ValueError()
        def pairs(items):
            result = {}
            for key, value in items:
                if key in result: raise ValueError()
                result[key] = value
            return result
        v = json.loads(lines[0], object_pairs_hook=pairs)
        if (not isinstance(v, dict) or set(v) != {'run', 'mode', 'result', 'phase', 'customer', 'customerContent'} | set(EXPECTED[mode])
                or v['run'] != run or v['mode'] != mode or v['result'] != 'PASS' or v['phase'] != mode): raise ValueError()
        for k, expected in EXPECTED[mode].items():
            if mode == 'session' and k == 'sessions': continue
            if mode == 'setup' and k == 'fixtureMetadataRows':
                if not isinstance(v[k],dict) or set(v[k]) != set(expected) or any(type(n) is not int or n < 0 for n in v[k].values()): raise ValueError()
                continue
            if type(v[k]) is not type(expected) or v[k] != expected: raise ValueError()
        if mode == 'session':
            import base64
            rows = v['sessions']
            if not isinstance(rows, list) or len(rows) != 2: raise ValueError()
            actors = set()
            for row in rows:
                if not isinstance(row, dict) or set(row) != {'actor','cookieName','expiresAt','sealedCookie'}: raise ValueError()
                if type(row['actor']) is not int or not 1 <= row['actor'] <= 9007199254740991 or row['actor'] in actors: raise ValueError()
                actors.add(row['actor'])
                if (not isinstance(row['cookieName'], str) or not re.fullmatch('wordpress_logged_in_[a-f0-9]{32}',row['cookieName'])
                        or type(row['expiresAt']) is not int or not time.time() < row['expiresAt'] <= time.time()+86400
                        or not isinstance(row['sealedCookie'], str) or not 40 <= len(row['sealedCookie']) <= 8192
                        or len(base64.b64decode(row['sealedCookie'], validate=True)) <= 28): raise ValueError()
        if mode == 'cleanup' and any(type(n) is not int for n in v['residual'].values()): raise ValueError()
        if not isinstance(v['customer'], dict) or set(v['customer']) != TABLES: raise ValueError()
        for item in list(v['customer'].values())+[v['customerContent']]:
            if (not isinstance(item, dict) or set(item) != {'count', 'sha256'} or type(item['count']) is not int or item['count'] < 0
                    or not isinstance(item['sha256'], str) or not re.fullmatch('[a-f0-9]{64}', item['sha256'])): raise ValueError()
        return v
    except Exception: raise AssertionError('Owned demo pilot fixture protocol rejected') from None


def operation(mode, run):
    owned_run(run)
    if mode not in EXPECTED or not all(os.getenv(k) == '1' for k in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_CMS_DEMO_PILOT_ALLOW', 'WEACT_STAGE_REMOTE_DB_PILOT_ALLOW')):
        raise AssertionError('Owned demo pilot transport refused')
    args = ['docker', 'compose', '--env-file', os.getenv('WEACT_NEXT_CMS_DEMO_PILOT_ENV_FILE', '.env'),
            '--env-file', os.getenv('WEACT_NEXT_CMS_DEMO_PILOT_RUNTIME_ENV_FILE', '.env.runtime'),
            'run', '--rm', '-T', '--no-deps', '--user', '33:33', '-v', str(ROOT)+':/workspace:ro',
            '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_STAGE_REMOTE_DB_PILOT_ALLOW=1', '-e', 'WEACT_NEXT_CMS_DEMO_PILOT_ALLOW=1',
            '-e', 'WEACT_NEXT_CMS_DEMO_PILOT_RUN='+run, '-e', 'WEACT_NEXT_CMS_DEMO_PILOT_MODE='+mode,
            'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-demo-pilot.php";']
    try:
        result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=180)
        if result.returncode != 0: raise ValueError()
        return fixture_output(result.stdout, run, mode)
    except Exception: raise AssertionError('Owned demo pilot operation failed: '+mode) from None


def qualification(run, call, path):
    owned_run(run)
    if path.exists(): raise AssertionError('Owned demo pilot proof already exists')
    proof = {'checkpoint': 'cp105', 'run': run, 'result': 'FAIL', 'phase': 'setup', 'cleanup': None,
             'customerConserved': False, 'nativeCLIOnly': True, 'httpValidated': False,
             'generalWordPressIsolationValidated': False, 'realClientAccounts': 0,
             'customerWrites': 0, 's3Writes': 0, 'ddlWrites': 0, 'writesEnabled': False,
             'fixtureAccountCreates': None, 'fixturePostCreates': None, 'unmarkedPartialUserRecovery': False}
    started = time.monotonic(); baseline = None; failure = None
    def persist():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as f:
            json.dump(proof, f, sort_keys=True); temporary = pathlib.Path(f.name)
        temporary.chmod(0o600); temporary.replace(path)
    persist()
    try:
        setup = call('setup', run); baseline = {'domain':setup['customer'],'contents':setup['customerContent']}; proof['customerBefore'] = baseline; proof['fixtureAccountCreates'] = 2; proof['fixturePostCreates'] = 4
        for k in EXPECTED['setup']: proof[k] = setup[k]
        proof['phase'] = 'verify'; persist()
        verified = call('verify', run)
        if {'domain':verified['customer'],'contents':verified['customerContent']} != baseline: raise AssertionError()
        for k in EXPECTED['verify']: proof[k] = verified[k]
    except BaseException: failure = proof['phase']
    finally:
        try:
            cleaned = call('cleanup', run); proof['cleanup'] = cleaned['residual']; proof['customerAfterCleanup'] = {'domain':cleaned['customer'],'contents':cleaned['customerContent']}
            if cleaned['residual'] != RESIDUAL or baseline is None or proof['customerAfterCleanup'] != baseline: raise AssertionError()
            proof['customerConserved'] = True
        except BaseException:
            proof['cleanupFailed'] = True
            if failure is None: failure = 'cleanup'
        proof['phase'] = failure or 'complete'; proof['elapsedSeconds'] = round(time.monotonic()-started, 3)
        if failure is None: proof['result'] = 'PASS'
        persist()
    if failure is not None: raise AssertionError('Owned demo pilot qualification failed: '+failure) from None
    return proof


class DemoPilotProtocol(unittest.TestCase):
    def sample(self, run, mode):
        v = {'run': run, 'mode': mode, 'phase': mode, 'result': 'PASS',
             'customer': {t: {'count': 0, 'sha256': 'a'*64} for t in TABLES},
             'customerContent': {'count': 0, 'sha256': 'a'*64}, **copy.deepcopy(EXPECTED[mode])}
        if mode == 'session':
            v['sessions'] = [{'actor': i, 'cookieName': 'wordpress_logged_in_'+'a'*32,
                              'expiresAt': int(time.time())+1800, 'sealedCookie': 'A'*80} for i in (7, 8)]
        return v

    def test_exact_protocol_and_no_unknown_private_values(self):
        run = str(uuid.uuid4())
        for mode in EXPECTED:
            v = self.sample(run, mode); self.assertEqual(fixture_output(MARKER+json.dumps(v), run, mode), v)
        for key, replacement in [('cookie', 'PRIVATE'), ('actor', 7), ('writeOperationsDisabled', False), ('visiblePerActor', True), ('run', str(uuid.uuid4()))]:
            v = self.sample(run, 'verify'); v[key] = replacement
            with self.assertRaises(AssertionError): fixture_output(MARKER+json.dumps(v), run, 'verify')
        v = self.sample(run, 'verify')
        for raw in ((MARKER+json.dumps(v)+'\n')*2, MARKER+json.dumps(v)[:-1]+',"run":"'+run+'"}', '', MARKER+'{}'):
            with self.assertRaises(AssertionError): fixture_output(raw, run, 'verify')

    def test_session_envelopes_reject_raw_cookies_duplicates_expiry_and_extras(self):
        run = str(uuid.uuid4())
        for kind in ('raw', 'extra', 'duplicate', 'expired', 'actor', 'cookieName', 'count'):
            v = self.sample(run, 'session')
            if kind == 'raw': v['sessions'][0]['sealedCookie'] = 'raw|cookie|token|signature'
            elif kind == 'extra': v['sessions'][0]['restNonce'] = 'PRIVATE'
            elif kind == 'duplicate': v['sessions'][1]['actor'] = 7
            elif kind == 'expired': v['sessions'][0]['expiresAt'] = int(time.time())-1
            elif kind == 'actor': v['sessions'][0]['actor'] = True
            elif kind == 'cookieName': v['sessions'][0]['cookieName'] = 'customer_cookie'
            else: v['sessions'] = v['sessions'][:1]
            with self.assertRaises(AssertionError): fixture_output(MARKER+json.dumps(v), run, 'session')

    def test_durable_proof_and_cleanup_without_session_envelope(self):
        run = str(uuid.uuid4()); calls = []
        with tempfile.TemporaryDirectory() as directory:
            p = pathlib.Path(directory)/'proof.json'
            def call(mode, supplied): calls.append(mode); return self.sample(supplied, mode)
            proof = qualification(run, call, p)
            self.assertEqual(calls, ['setup', 'verify', 'cleanup']); self.assertEqual(proof['result'], 'PASS')
            self.assertTrue(proof['customerConserved']); self.assertFalse(proof['httpValidated'])
            self.assertEqual(p.stat().st_mode & 0o777, 0o600)
            self.assertEqual(json.loads(p.read_text()), proof)
            self.assertNotIn('sealedCookie', p.read_text()); self.assertNotIn('cookieName', p.read_text())
            with self.assertRaises(AssertionError): qualification(run, call, p)

    def test_failures_cleanup_and_hash_mismatch(self):
        run = str(uuid.uuid4())
        for broken in ('setup', 'verify', 'cleanup', 'content'):
            with tempfile.TemporaryDirectory() as directory:
                p = pathlib.Path(directory)/'proof.json'; calls = []
                def call(mode, supplied):
                    calls.append(mode); self.assertEqual(json.loads(p.read_text())['result'], 'FAIL')
                    if mode == broken: raise KeyboardInterrupt('PRIVATE')
                    v = self.sample(supplied, mode)
                    if broken == 'content' and mode == 'cleanup': v['customerContent']['sha256'] = 'b'*64
                    return v
                with self.assertRaises(AssertionError): qualification(run, call, p)
                self.assertEqual(calls[-1], 'cleanup'); self.assertEqual(json.loads(p.read_text())['result'], 'FAIL')
                self.assertNotIn('PRIVATE', p.read_text())
                if broken in ('setup', 'content'): self.assertFalse(json.loads(p.read_text())['customerConserved'])

    def test_transport_explicit_remote_optin_and_exact_fixture_path(self):
        run = str(uuid.uuid4())
        with patch.dict(os.environ, {}, clear=True), patch('subprocess.run') as invoke:
            with self.assertRaises(AssertionError): operation('setup', run)
            invoke.assert_not_called()
        env = {'WEACT_STAGE_TEST_ALLOW':'1','WEACT_NEXT_CMS_DEMO_PILOT_ALLOW':'1','WEACT_STAGE_REMOTE_DB_PILOT_ALLOW':'1'}
        completed = subprocess.CompletedProcess([],0,MARKER+json.dumps(self.sample(run,'setup')),'')
        with patch.dict(os.environ, env, clear=True), patch('subprocess.run',return_value=completed) as invoke:
            operation('setup',run);args=invoke.call_args.args[0]
            self.assertIn('require "/workspace/scripts/fixtures/next-cms-demo-pilot.php";',args)
            self.assertIn('WEACT_STAGE_REMOTE_DB_PILOT_ALLOW=1',args);self.assertNotIn('WEACT_STAGE_INTERNAL_PILOT_ALLOW=1',args)
            self.assertIn('--no-deps',args);self.assertIn(str(ROOT)+':/workspace:ro',args)

    def test_fixture_requires_exact_signed_session_and_orphan_cleanup_guard(self):
        source = (ROOT/'scripts/fixtures/next-cms-demo-pilot.php').read_text()
        self.assertIn("hash('sha256',$parts['token'])", source)
        self.assertIn("WHERE post_parent=%d", source)
        self.assertIn("'fixtureScopeMetadataWrites'=>4", source)
        self.assertIn("'fixtureMetadataRows'=>", source)

    def test_pinned_native_seal_and_scope_refusal(self):
        source = r'''
define('WEACT_DEMO_PILOT_LIBRARY_ONLY',true);require 'scripts/fixtures/next-cms-demo-pilot.php';
function wp_salt($kind){return 'synthetic-offline-salt';}
$c=new ReflectionClass('NextCmsDemoPilotFixture');$run=$c->getProperty('run');$run->setValue(null,'12345678-1234-4234-8234-123456789abc');
$seal=$c->getMethod('seal');$open=$c->getMethod('unseal');$v=$seal->invoke(null,'synthetic-cookie');if($open->invoke(null,$v)!=='synthetic-cookie')exit(2);
$run->setValue(null,'22345678-1234-4234-8234-123456789abc');try{$open->invoke(null,$v);exit(3);}catch(RuntimeException $expected){}
$mode=$c->getMethod('environment');
$base=['stage'=>true,'prefix'=>'weactnew_','scope'=>'weact-new','writeScope'=>'disabled','worker'=>'0','url'=>'https://weact-new.devfor.link/'];
if($mode->invoke(null,$base+['db'=>'stage.devfor.link:3306','s3'=>'http://stage.devfor.link:9000','remote'=>true,'internal'=>false])!=='remote')exit(4);
if($mode->invoke(null,$base+['db'=>'mariadb:3306','s3'=>'http://minio:9000','remote'=>false,'internal'=>true])!=='internal')exit(5);
foreach([['db'=>'mariadb:3306','s3'=>'http://minio:9000','remote'=>false,'internal'=>false],['db'=>'localhost','s3'=>'http://minio:9000','remote'=>false,'internal'=>true],['db'=>'mariadb:3306','s3'=>'http://customer:9000','remote'=>false,'internal'=>true],['db'=>'stage.devfor.link','s3'=>'http://stage.devfor.link:9000','remote'=>false,'internal'=>false]]as$bad){try{$mode->invoke(null,$base+$bad);exit(6);}catch(RuntimeException $expected){}}
foreach(['stage'=>false,'prefix'=>'wp_','scope'=>'customer','writeScope'=>'fixture','worker'=>'1','url'=>'http://weact-new.devfor.link/']as$k=>$v){try{$mode->invoke(null,array_replace($base,[$k=>$v])+['db'=>'mariadb:3306','s3'=>'http://minio:9000','internal'=>true,'remote'=>false]);exit(7);}catch(RuntimeException $expected){}}
echo 'Demo pilot protocol passed';
'''
        r = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(ROOT)+':/app:ro','-w','/app',
                            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','-r',source],capture_output=True,text=True,timeout=30)
        self.assertEqual(r.returncode, 0, 'Offline demo pilot native protocol failed'); self.assertIn('Demo pilot protocol passed', r.stdout)


    def test_pinned_native_foreign_ownership_cap_denial_and_expired_scope(self):
        source = r"""
define('WEACT_DEMO_PILOT_LIBRARY_ONLY',true);define('ARRAY_A','ARRAY_A');
require 'scripts/fixtures/next-cms-demo-pilot.php';require 'wp-content/plugins/weact-core/src/CmsDemoScope.php';
class WP_User {public $ID=7,$user_login,$user_email,$display_name='합성 읽기 데모 계정 1',$roles=['weact_client'],$caps=[],$allcaps=[];}
class WP_Post {public $ID=11,$post_type='weact_story',$post_author=7;}
class DB {public $prefix='weactnew_',$usermeta='usermeta',$last_error='';function prepare($sql,...$args){return $sql;}function get_var($sql){return '0';}function get_col($sql){return $GLOBALS['markerIds'];}}
$wpdb=new DB;$current=7;$markerIds=[7];$meta=[];
function clean_user_cache($id){}function wp_cache_delete($id,$group){}function wp_set_current_user($id){$GLOBALS['current']=$id;}
function get_current_user_id(){return $GLOBALS['current'];}function get_user_by($field,$value){return $GLOBALS['ownerObject'];}
function get_userdata($id){return $GLOBALS['ownerObject'];}function user_can($u,$cap){return $u->allcaps[$cap]??false;}
function get_user_meta($id,$key='',$single=false){$m=$GLOBALS['meta'];return $key===''?$m:($single?($m[$key][0]??''):($m[$key]??[]));}
function metadata_exists($type,$id,$key){return array_key_exists($key,$GLOBALS['meta']);}
function get_post_meta($id,$key,$single=false){return ['_weact_board_tab'=>'rescue','_weact_next_cms_fixture_run'=>$GLOBALS['runValue'],'_weact_public_id'=>$GLOBALS['scopeValue']['resources']['stories.rescue'][$id]??''][$key]??'';}
class_alias('FixtureCategory','Weact\\CmsCategory');class FixtureCategory {static function category($p){return 'rescue';}}
$c=new ReflectionClass('NextCmsDemoPilotFixture');$runValue='12345678-1234-4234-8234-123456789abc';$c->getProperty('run')->setValue(null,$runValue);
$ownerObject=new WP_User;$ownerObject->user_login=$c->getMethod('login')->invoke(null,0);$ownerObject->user_email=$ownerObject->user_login.'@example.invalid';
foreach($c->getConstant('DENY')as$cap)$ownerObject->caps[$cap]=false;$ownerObject->allcaps=$ownerObject->caps+['read'=>true,'weact_client'=>true];
$state=['expiresAt'=>time()+1800,'actors'=>[['id'=>7],['id'=>8]],'posts'=>[['id'=>11,'actorIndex'=>0,'uuid'=>'11111111-1111-4111-8111-111111111111'],['id'=>12,'actorIndex'=>0,'uuid'=>'22222222-2222-4222-8222-222222222222']]];
$scopeValue=$c->getMethod('scope')->invoke(null,$state,0);$meta=['_weact_next_cms_demo_pilot_run'=>[$runValue],'_weact_client_permissions'=>[$c->getMethod('policy')->invoke(null)],Weact\CmsDemoScope::META=>[$scopeValue]];
$userMethod=$c->getMethod('user');if($userMethod->invoke(null,$state,0,true)!==$ownerObject)exit(2);
$original=clone $ownerObject;$originalMeta=$meta;
foreach(['email','role','marker','duplicate','actor','foreignMarker','foreignGrant','missingDeny','classicEdit','manage']as$case){
 $ownerObject=clone $original;$meta=$originalMeta;$markerIds=[7];$candidate=$state;
 if($case==='email')$ownerObject->user_email='customer@example.invalid';if($case==='role')$ownerObject->roles=['administrator'];
 if($case==='marker')$meta['_weact_next_cms_demo_pilot_run']=[];if($case==='duplicate')$meta['_weact_next_cms_demo_pilot_run']=[$runValue,$runValue];
 if($case==='actor')$candidate['actors'][0]['id']=9;if($case==='foreignMarker')$markerIds=[7,99];if($case==='foreignGrant')$meta['_weact_next_popup_fixture_grant']=[[]];
 if($case==='missingDeny')unset($ownerObject->caps['edit_posts']);if($case==='classicEdit'){$ownerObject->caps['edit_weact_contents']=true;$ownerObject->allcaps['edit_weact_contents']=true;}
 if($case==='manage'){$ownerObject->caps['weact_manage']=true;$ownerObject->allcaps['weact_manage']=true;}
 try{$userMethod->invoke(null,$candidate,0,true);exit(3);}catch(RuntimeException $expected){}
}
$ownerObject=clone $original;$meta=$originalMeta;$markerIds=[7];$current=7;$post=new WP_Post;
if(!Weact\CmsDemoScope::allowsResource('stories.rescue')||!Weact\CmsDemoScope::allowsPost($post,'stories.rescue'))exit(4);
$meta[Weact\CmsDemoScope::META][0]['expiresAt']=1;if(Weact\CmsDemoScope::allowsResource('stories.rescue')||Weact\CmsDemoScope::allowsPost($post,'stories.rescue'))exit(5);
$meta=$originalMeta;$current=8;if(Weact\CmsDemoScope::allowsPost($post,'stories.rescue'))exit(6);
define('LOGGED_IN_COOKIE','synthetic_offline_cookie');function wp_salt($kind){return 'synthetic-offline-salt';}
function wp_validate_auth_cookie($cookie,$kind){return 7;}function wp_parse_auth_cookie($cookie,$kind){return $GLOBALS['cookieParts'];}
class FixtureBridge {static function session(){wp_set_current_user(7);return ['actor'=>['id'=>7]];}}class_alias('FixtureBridge','Weact\\CmsBridge');
$meta=$originalMeta;$state['actors'][0]['tokenHash']=hash('sha256','synthetic-token');$state['actors'][0]['sealedCookie']=$c->getMethod('seal')->invoke(null,'synthetic-cookie');
$cookieParts=['expiration'=>(string)$state['expiresAt'],'token'=>'synthetic-token'];$meta['session_tokens']=[[$state['actors'][0]['tokenHash']=>['expiration'=>$state['expiresAt']]]];
$authenticate=$c->getMethod('authenticate');if($authenticate->invoke(null,$state,0)!=='synthetic-cookie')exit(7);
foreach(['expired','hash','session','expiration']as$case){$candidate=$state;$originalSessions=$meta['session_tokens'];$cookieParts=['expiration'=>(string)$state['expiresAt'],'token'=>'synthetic-token'];
 if($case==='expired')$candidate['expiresAt']=1;if($case==='hash')$candidate['actors'][0]['tokenHash']=str_repeat('a',64);
 if($case==='session')$meta['session_tokens'][0][str_repeat('b',64)]=['expiration'=>$state['expiresAt']];if($case==='expiration')$cookieParts['expiration']='1';
 try{$authenticate->invoke(null,$candidate,0);exit(8);}catch(RuntimeException $expected){}$meta['session_tokens']=$originalSessions;
}
echo 'Demo pilot ownership passed';
"""
        r = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(ROOT)+':/app:ro','-w','/app',
                            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','-r',source],capture_output=True,text=True,timeout=30)
        self.assertEqual(r.returncode, 0, 'Offline demo pilot ownership protocol failed'); self.assertIn('Demo pilot ownership passed', r.stdout)


class DemoPilotStage(unittest.TestCase):
    def test_remote_database_native_qualification(self):
        if not all(os.getenv(k) == '1' for k in ('WEACT_STAGE_TEST_ALLOW','WEACT_NEXT_CMS_DEMO_PILOT_ALLOW','WEACT_STAGE_REMOTE_DB_PILOT_ALLOW')):
            self.skipTest('Root serialized demo pilot opt-in required')
        run = owned_run(os.getenv('WEACT_NEXT_CMS_DEMO_PILOT_RUN'))
        qualification(run, operation, ROOT/'artifacts'/('next-cms-cp105-demo-pilot-'+run+'-proof.json'))


if __name__ == '__main__': unittest.main(verbosity=2)
