"""CP103 owned metadata-only native CLI qualification. Root serializes stage runs."""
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
MARKER = 'WEACT_ANIMAL_THUMBNAILS_JSON='
TABLES = {'animals', 'animal_state_events', 'animal_media', 'animal_content', 'external_links',
          'upload_sessions', 'source_records', 'media_assets', 'media_variants'}
RESIDUAL = dict.fromkeys(('animals', 'media', 'users', 'sessions', 'options', 'references'), 0)
EXPECTED = {
    'setup': {'animals': 2, 'accounts': 2, 'sessions': 2, 'fixtureCreationWrites': 4, 'fixtureVariantWrites': 1},
    'verify': {'batchReads': 10, 'productionDml': 0, 'cardOnly': True, 'nullThumbnail': True,
               'rightsDenied': True, 'processingPlaceholder': True, 'staleDenied': True,
               'missingDenied': True, 'controlDenied': True, 'disabledDenied': True,
               'anonymousDenied': True, 'invalidDenied': True, 'inputOrder': True,
               'fixtureAssetStateWrites': 4, 'fixtureUnchanged': True, 'transactionClosed': True},
    'cleanup': {'residual': RESIDUAL, 'transactionClosed': True},
}


def owned_run(run):
    if not isinstance(run, str) or not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}', run):
        raise AssertionError('Owned thumbnail fixture protocol rejected')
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
        if (not isinstance(v, dict) or set(v) != {'run', 'mode', 'result', 'phase', 'customer'} | set(EXPECTED[mode])
                or v['run'] != run or v['mode'] != mode or v['result'] != 'PASS' or v['phase'] != mode): raise ValueError()
        for k, expected in EXPECTED[mode].items():
            if type(v[k]) is not type(expected) or v[k] != expected: raise ValueError()
        if mode == 'cleanup' and any(type(n) is not int for n in v['residual'].values()): raise ValueError()
        if not isinstance(v['customer'], dict) or set(v['customer']) != TABLES: raise ValueError()
        for item in v['customer'].values():
            if (not isinstance(item, dict) or set(item) != {'count', 'sha256'} or type(item['count']) is not int or item['count'] < 0
                    or not isinstance(item['sha256'], str) or not re.fullmatch('[a-f0-9]{64}', item['sha256'])): raise ValueError()
        return v
    except Exception: raise AssertionError('Owned thumbnail fixture protocol rejected') from None


def operation(mode, run):
    owned_run(run)
    if mode not in EXPECTED or not all(os.getenv(k) == '1' for k in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_ANIMAL_THUMBNAILS_TEST_ALLOW')):
        raise AssertionError('Owned thumbnail transport refused')
    args = ['docker', 'compose', '--env-file', os.getenv('WEACT_NEXT_ANIMAL_THUMBNAILS_ENV_FILE', '.env'),
            '--env-file', os.getenv('WEACT_NEXT_ANIMAL_THUMBNAILS_RUNTIME_ENV_FILE', '.env.runtime'),
            'run', '--rm', '-T', '--no-deps', '--user', '33:33', '-v', str(ROOT)+':/workspace:ro',
            '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_ANIMAL_THUMBNAILS_TEST_ALLOW=1',
            '-e', 'WEACT_NEXT_ANIMAL_THUMBNAILS_RUN='+run, '-e', 'WEACT_NEXT_ANIMAL_THUMBNAILS_MODE='+mode,
            'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-animal-thumbnails.php";']
    try:
        result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=180)
        if result.returncode != 0: raise ValueError()
        return fixture_output(result.stdout, run, mode)
    except Exception: raise AssertionError('Owned thumbnail operation failed: '+mode) from None


def qualification(run, call, path):
    owned_run(run)
    if path.exists(): raise AssertionError('Owned thumbnail proof already exists')
    proof = {'checkpoint': 'cp103', 'run': run, 'result': 'FAIL', 'phase': 'setup', 'cleanup': None,
             'customerConserved': False, 'nativeCLIOnly': True, 'httpValidated': False,
             'syntheticMetadataOnly': True, 's3Validated': False, 's3Reads': 0, 's3Writes': 0,
             'customerWrites': 0, 'ddlWrites': 0, 'unmarkedPartialUserRecovery': False}
    started = time.monotonic(); baseline = None; failure = None
    def persist():
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as f:
            json.dump(proof, f, sort_keys=True); temporary = pathlib.Path(f.name)
        temporary.chmod(0o600); temporary.replace(path)
    persist()
    try:
        setup = call('setup', run); baseline = setup['customer']; proof['customerBefore'] = baseline
        for k in EXPECTED['setup']: proof[k] = setup[k]
        proof['phase'] = 'verify'; persist()
        verified = call('verify', run)
        if verified['customer'] != baseline: raise AssertionError()
        for k in EXPECTED['verify']: proof[k] = verified[k]
    except BaseException: failure = proof['phase']
    finally:
        try:
            cleaned = call('cleanup', run); proof['cleanup'] = cleaned['residual']; proof['customerAfterCleanup'] = cleaned['customer']
            if cleaned['residual'] != RESIDUAL or baseline is None or cleaned['customer'] != baseline: raise AssertionError()
            proof['customerConserved'] = True
        except BaseException:
            proof['cleanupFailed'] = True
            if failure is None: failure = 'cleanup'
        proof['phase'] = failure or 'complete'; proof['elapsedSeconds'] = round(time.monotonic()-started, 3)
        if failure is None: proof['result'] = 'PASS'
        persist()
    if failure is not None: raise AssertionError('Owned thumbnail qualification failed: '+failure) from None
    return proof


class AnimalThumbnailsProtocol(unittest.TestCase):
    def sample(self, run, mode):
        return {'run': run, 'mode': mode, 'result': 'PASS', 'phase': mode,
                'customer': {t: {'count': 0, 'sha256': 'a'*64} for t in TABLES},
                **copy.deepcopy(EXPECTED[mode])}

    def test_exact_safe_protocol(self):
        run = str(uuid.uuid4())
        for mode in EXPECTED:
            value = self.sample(run, mode)
            self.assertEqual(fixture_output(MARKER+json.dumps(value), run, mode), value)

    def test_unknown_duplicate_foreign_private_and_wrong_types(self):
        run = str(uuid.uuid4()); value = self.sample(run, 'verify')
        invalid = ['', MARKER+'{}', (MARKER+json.dumps(value)+'\n')*2,
                   MARKER+json.dumps(value)[:-1]+',"run":"'+run+'"}']
        for key, replacement in [('run', str(uuid.uuid4())), ('phase', 'PRIVATE_SQL'),
                                 ('batchReads', True), ('productionDml', 1), ('cardOnly', False),
                                 ('cookie', 'PRIVATE'), ('object_key', 'PRIVATE')]:
            bad = copy.deepcopy(value); bad[key] = replacement; invalid.append(MARKER+json.dumps(bad))
        for raw in invalid:
            with self.assertRaisesRegex(AssertionError, '^Owned thumbnail fixture protocol rejected$'):
                fixture_output(raw, run, 'verify')

    def test_customer_and_residual_proofs_exact(self):
        run = str(uuid.uuid4()); value = self.sample(run, 'cleanup')
        for kind in ('hash', 'table', 'count', 'residue', 'boolzero'):
            bad = copy.deepcopy(value)
            if kind == 'hash': bad['customer']['media_assets']['sha256'] = 'private'
            elif kind == 'table': bad['customer']['unknown'] = {'count': 0, 'sha256': 'a'*64}
            elif kind == 'count': bad['customer']['animals']['count'] = False
            elif kind == 'residue': bad['residual']['media'] = 1
            else: bad['residual']['sessions'] = False
            with self.assertRaises(AssertionError): fixture_output(MARKER+json.dumps(bad), run, 'cleanup')

    def test_uuid_and_limits(self):
        run = str(uuid.uuid4()); raw = MARKER+json.dumps(self.sample(run, 'setup'))
        for invalid in (None, run.upper(), str(uuid.uuid1()), 'invalid'):
            with self.assertRaises(AssertionError): fixture_output(raw, invalid, 'setup')
        with self.assertRaises(AssertionError): fixture_output(raw+' '*65536, run, 'setup')

    def test_success_durable_private_and_no_http_or_storage_claim(self):
        run = str(uuid.uuid4()); calls = []
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory)/'proof.json'
            def call(mode, supplied): calls.append(mode); return self.sample(supplied, mode)
            proof = qualification(run, call, path)
            self.assertEqual(calls, ['setup', 'verify', 'cleanup'])
            self.assertEqual(proof['result'], 'PASS'); self.assertEqual(proof['cleanup'], RESIDUAL)
            self.assertTrue(proof['customerConserved']); self.assertTrue(proof['nativeCLIOnly'])
            self.assertTrue(proof['syntheticMetadataOnly']); self.assertFalse(proof['httpValidated'])
            self.assertFalse(proof['s3Validated']); self.assertEqual(proof['s3Writes'], 0)
            self.assertEqual(proof['productionDml'], 0)
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertEqual(json.loads(path.read_text()), proof)
            for private in ('cookie', 'restNonce', 'object_key', 'assetId'):
                self.assertNotIn(private, path.read_text())

    def test_failures_and_interruptions_cleanup_and_persist(self):
        for broken in ('setup', 'verify', 'cleanup'):
            run = str(uuid.uuid4()); calls = []
            with tempfile.TemporaryDirectory() as directory:
                path = pathlib.Path(directory)/'proof.json'
                def call(mode, supplied):
                    calls.append(mode)
                    self.assertEqual(json.loads(path.read_text())['result'], 'FAIL')
                    if mode == broken: raise KeyboardInterrupt('PRIVATE')
                    return self.sample(supplied, mode)
                with self.assertRaisesRegex(AssertionError, '^Owned thumbnail qualification failed: '+broken+'$'):
                    qualification(run, call, path)
                proof = json.loads(path.read_text())
                self.assertEqual(proof['result'], 'FAIL'); self.assertEqual(calls[-1], 'cleanup')
                if broken == 'setup': self.assertFalse(proof['customerConserved'])
                self.assertNotIn('PRIVATE', path.read_text())

    def test_customer_change_and_existing_journal_refused(self):
        run = str(uuid.uuid4())
        with tempfile.TemporaryDirectory() as directory:
            path = pathlib.Path(directory)/'proof.json'
            def call(mode, supplied):
                v = self.sample(supplied, mode)
                if mode == 'cleanup': v['customer']['animals']['sha256'] = 'b'*64
                return v
            with self.assertRaisesRegex(AssertionError, 'failed: cleanup'): qualification(run, call, path)
            self.assertFalse(json.loads(path.read_text())['customerConserved'])
            with self.assertRaisesRegex(AssertionError, 'proof already exists'): qualification(run, call, path)

    def test_transport_offline_gates_and_command(self):
        run = str(uuid.uuid4()); completed = subprocess.CompletedProcess([], 0, MARKER+json.dumps(self.sample(run, 'setup')), '')
        with patch.dict(os.environ, {}, clear=True), patch('subprocess.run') as invoke:
            with self.assertRaises(AssertionError): operation('setup', run)
            invoke.assert_not_called()
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1', 'WEACT_NEXT_ANIMAL_THUMBNAILS_TEST_ALLOW': '1'}, clear=True), patch('subprocess.run', return_value=completed) as invoke:
            self.assertEqual(operation('setup', run)['accounts'], 2)
            args = invoke.call_args.args[0]
            self.assertIn('--no-deps', args); self.assertIn('--user', args)
            self.assertIn(str(ROOT)+':/workspace:ro', args)
            self.assertIn('WEACT_NEXT_ANIMAL_THUMBNAILS_RUN='+run, args)
            self.assertIn('require "/workspace/scripts/fixtures/next-cms-animal-thumbnails.php";', args)

    def test_native_fixture_exists_and_ownership_seal_protocol(self):
        source = r'''
define('WEACT_ANIMAL_THUMBNAILS_FIXTURE_LIBRARY_ONLY',true);
require 'scripts/fixtures/next-cms-animal-thumbnails.php';
function wp_salt($kind){return 'offline-only-secret';}
$r=new ReflectionClass('NextCmsAnimalThumbnailsFixture');
$run=$r->getProperty('run');$run->setValue(null,'12345678-1234-4234-8234-123456789abc');
$seal=$r->getMethod('seal');$open=$r->getMethod('unseal');
$v=$seal->invoke(null,'private-cookie');if($open->invoke(null,$v)!=='private-cookie')exit(2);
$raw=base64_decode($v,true);$raw[12]=chr(ord($raw[12])^1);
try{$open->invoke(null,base64_encode($raw));exit(3);}catch(RuntimeException $expected){}
$run->setValue(null,'22345678-1234-4234-8234-123456789abc');
try{$open->invoke(null,$v);exit(4);}catch(RuntimeException $expected){}
$id=$r->getMethod('identity');$a=$id->invoke(null,'empty');$b=$id->invoke(null,'asset');
if($a===$b || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-8[a-f0-9]{3}-[a-f0-9]{12}$/D',$a))exit(5);
echo 'Owned thumbnail fixture protocol assertions passed';
'''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', str(ROOT)+':/app:ro', '-w', '/app',
                                 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
                                 '-r', source], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, 'Offline native thumbnail fixture protocol failed')
        self.assertIn('Owned thumbnail fixture protocol assertions passed', result.stdout)

    def test_native_account_and_asset_guards_refuse_foreign_identity(self):
        source = r'''
define('WEACT_ANIMAL_THUMBNAILS_FIXTURE_LIBRARY_ONLY',true);
require 'scripts/fixtures/next-cms-animal-thumbnails.php';
class WP_User {public $ID=7;public $user_login;public $user_email;public $display_name='합성 썸네일 owner';public $roles=['weact_client'];}
function clean_user_cache($id){} function wp_cache_delete($key,$group){} function wp_set_current_user($id){}
function get_user_by($key,$login){return $GLOBALS['user'];} function get_userdata($id){return $GLOBALS['user'];}
function get_user_meta($id,$key,$single=false){return $GLOBALS['marker'];}
class FixtureDb {
public $prefix='weactnew_';public $posts='weactnew_posts';public $usermeta='weactnew_usermeta';public $last_error='';public $row;
function prepare($sql,...$values){return $sql;} function get_var($sql){return '0';} function get_col($sql){return ['7'];}
function get_row($sql,$type){return $this->row;}
}
define('ARRAY_A','ARRAY_A');$GLOBALS['wpdb']=new FixtureDb;
$r=new ReflectionClass('NextCmsAnimalThumbnailsFixture');$run='12345678-1234-4234-8234-123456789abc';$r->getProperty('run')->setValue(null,$run);
$login=$r->getMethod('login')->invoke(null,'owner');$u=new WP_User;$u->user_login=$login;$u->user_email=$login.'@example.invalid';
$GLOBALS['user']=$u;$GLOBALS['marker']=[$run];$state=['actors'=>['owner'=>7,'control'=>0]];
$userMethod=$r->getMethod('user');if($userMethod->invoke(null,$state,'owner')!==$u)exit(2);
foreach(['email','role','marker','duplicate','actor','name']as$case){
 $old=clone$u;$m=$GLOBALS['marker'];$s=$state;
 if($case==='email')$u->user_email='customer@example.invalid';
 if($case==='role')$u->roles=['administrator'];
 if($case==='marker')$GLOBALS['marker']=[];
 if($case==='duplicate')$GLOBALS['marker']=[$run,$run];
 if($case==='actor')$s['actors']['owner']=8;
 if($case==='name')$u->display_name='Customer';
 try{$userMethod->invoke(null,$s,'owner');exit(3);}catch(RuntimeException $expected){}
 $u=$old;$GLOBALS['user']=$u;$GLOBALS['marker']=$m;
}
$assetId=$r->getMethod('identity')->invoke(null,'asset');
$a=['id'=>'11','public_id'=>$assetId,'original_key'=>$r->getMethod('original')->invoke(null),'original_sha256'=>$r->getMethod('digest')->invoke(null),
 'original_filename'=>'cp103-'.$run.'.webp','mime_type'=>'image/webp','byte_size'=>'32','width_px'=>'2','height_px'=>'2','asset_version'=>'1',
 'processing_status'=>'ready','rights_status'=>'authorized','rights_evidence'=>'synthetic-metadata-only:cp103:'.$run,'uploaded_by_ref'=>'wp:7','source_url'=>null,'deleted_at'=>null];
$asset=$r->getMethod('asset');$GLOBALS['wpdb']->row=$a;if($asset->invoke(null,$state)!==$a)exit(4);
foreach(['uploaded_by_ref'=>'wp:8','public_id'=>$run,'rights_evidence'=>'customer','original_key'=>'customer-key','source_url'=>'https://customer.invalid','deleted_at'=>'2026-01-01','asset_version'=>'2']as$key=>$bad){
 $GLOBALS['wpdb']->row=array_replace($a,[$key=>$bad]);try{$asset->invoke(null,$state);exit(5);}catch(RuntimeException $expected){}
}
echo 'Owned thumbnail identity assertions passed';
'''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', str(ROOT)+':/app:ro', '-w', '/app',
                                 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
                                 '-r', source], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, 'Offline native thumbnail ownership guard failed')
        self.assertIn('Owned thumbnail identity assertions passed', result.stdout)


class AnimalThumbnailsStage(unittest.TestCase):
    def test_owned_native_metadata_batch(self):
        if not all(os.getenv(k) == '1' for k in ('WEACT_STAGE_TEST_ALLOW', 'WEACT_NEXT_ANIMAL_THUMBNAILS_TEST_ALLOW')):
            self.skipTest('Root serialized native thumbnail opt-in required')
        run = owned_run(os.getenv('WEACT_NEXT_ANIMAL_THUMBNAILS_RUN'))
        qualification(run, operation, ROOT/'artifacts'/('next-cms-cp103-animal-thumbnails-'+run+'-proof.json'))


if __name__ == '__main__': unittest.main(verbosity=2)
