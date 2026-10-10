"""Opt-in v3 native proof, using only the CP61 owned seed/upload/cleanup protocol.

No user-provided attachment IDs; only a new synthetic PNG uploaded by the new
fixture actor through scoped native REST dispatch. Live HTTP gates stay closed.
Cookies and upstream bodies remain in memory. Root serializes runs.
"""
import os
import re
from unittest.mock import patch
import subprocess
import unittest
import uuid
from tests import test_next_cms_photo_save_stage as photo

ENABLED = (os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1'
           and os.environ.get('WEACT_NEXT_CMS_PHOTO_SAVE_TEST_ALLOW') == '1'
           and os.environ.get('WEACT_NEXT_CMS_LINK_CARD_THUMBNAIL_TEST_ALLOW') == '1')


class ThumbnailProtocol(unittest.TestCase):
    def test_upload_seed_is_synthetic_and_qualification_is_explicit(self):
        self.assertEqual(photo.synthetic_png()[:8], b'\x89PNG\r\n\x1a\n')
        run = str(uuid.uuid4())
        self.assertEqual(photo.fixture_output(photo.MARKER + '{"run":"' + run + '"}', run), {'run': run})

    def test_final_owned_inventory_releases_only_fixture_http_denial(self):
        # Execute the actual narrow PHP phase against a fake storage transport. No DB/network.
        code = r'''<?php
$source=file_get_contents($argv[1]);$class=explode("\ntry{NextCmsPhotoSaveFixture::run();}",$source,2)[0];
eval(substr($class,5));
$start=strpos($source,"            self::".'$thumbnailPhase'."='INVENTORY';");
$end=strpos($source,"            self::".'$thumbnailPhase'."='COMPLETE';",$start);
if($start===false || $end===false)throw new RuntimeException('Missing fixture inventory phase');
$phase=substr($source,$start,$end-$start);$denied=true;$removed=0;
function remove_filter($hook,$callback,$priority){if($hook!=='pre_http_request' || $priority!==PHP_INT_MAX)throw new RuntimeException('Unexpected filter removal');$GLOBALS['denied']=false;$GLOBALS['removed']++;}
function get_post_meta($id,$key,$single){return ['state'=>'saved'];}
$run=Closure::bind(static function($phase){
    $attachment=7;$http=static fn()=>null;
    $items=['originals'=>[['key'=>'cms/originals/owned.png']],'derivatives'=>[['key'=>'cms/derivatives/owned.webp']]];
    $inventory=$items;$updated=[7=>['manifest'=>['uuid'=>'owned'],'paths'=>['originals'=>['cms/originals/owned.png'],'derivatives'=>['cms/derivatives/owned.webp']],'pending'=>['state'=>'saved']]];
    $store=new class($items){public function __construct(private array $items){}public function inventory($kind,$prefix,$limit){if($GLOBALS['denied'])throw new RuntimeException('Fixture denied its own storage inventory');return ['truncated'=>false,'items'=>$this->items[$kind]];}};
    eval($phase);
},null,NextCmsPhotoSaveFixture::class);
$run($phase);if($removed!==1 || $denied)throw new RuntimeException('Inventory transport not released');
echo "Owned final inventory transport passed\n";
'''
        result = subprocess.run(['php', '-f', '/dev/stdin', '--', str(photo.ROOT / 'scripts/fixtures/next-cms-photo-save.php')],
                                input=code, capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, 0, 'Offline owned inventory phase failed')
        self.assertEqual(result.stdout.strip(), 'Owned final inventory transport passed')

    def test_failure_reports_only_allowlisted_phase(self):
        runner = LinkCardThumbnailStage(methodName='runTest')
        runner.run_id = str(uuid.uuid4())
        result = subprocess.CompletedProcess([], 1, stdout='', stderr='password=secret <html>\nOwned thumbnail phase: SAVE_INITIAL\n')
        with patch.object(subprocess, 'run', return_value=result):
            with self.assertRaises(AssertionError) as error:
                runner.fixture_command('thumbnail-qualify')
        self.assertIn('SAVE_INITIAL', str(error.exception))
        self.assertNotIn('secret', str(error.exception))
        self.assertNotIn('<html>', str(error.exception))
        result.stderr = 'Owned thumbnail phase: UNTRUSTED_DYNAMIC_VALUE\npassword=secret'
        with patch.object(subprocess, 'run', return_value=result):
            with self.assertRaises(AssertionError) as error:
                runner.fixture_command('thumbnail-qualify')
        self.assertNotIn('UNTRUSTED', str(error.exception))


@unittest.skipUnless(ENABLED, 'Dedicated thumbnail fixture requires root serialized opt-in')
class LinkCardThumbnailStage(unittest.TestCase):
    def fixture_command(self, mode):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_LINK_CARD_THUMBNAIL_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture',
                '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_MODE=' + mode,
                '-e', 'WEACT_NEXT_CMS_PHOTO_SAVE_RUN=' + self.run_id,
                'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-photo-save.php";']
        try:
            result = subprocess.run(args, cwd=photo.ROOT, capture_output=True, text=True, timeout=150)
        except Exception:
            raise AssertionError('Owned thumbnail fixture process failed: ' + mode) from None
        phase = re.search(r'Owned thumbnail phase: (GUARD|ASSET|SAVE_INITIAL|NATIVE_INITIAL|PROJECTION_INITIAL|PROMOTION|REVISION_RECORD|REVISION_DETAIL|INVALID_ROLLBACK|SAVE_MODIFIED|VERIFY_MODIFIED|RESTORE|VERIFY_RESTORED|SAVE_ORDINARY|VERIFY_ORDINARY|INVENTORY|COMPLETE)\b', result.stdout + result.stderr)
        self.assertEqual(result.returncode, 0, 'Owned thumbnail fixture operation failed: ' + mode + (': ' + phase[1] if phase else ''))
        return photo.fixture_output(result.stdout, self.run_id)

    def test_owned_thumbnail_native_save_revision_and_ordinary_link(self):
        self.run_id, self.mutation_id = str(uuid.uuid4()), str(uuid.uuid4())
        try:
            self.fixture = self.fixture_command('create')
            self.assertFalse(self.fixture['nativeEditCap'])
            self.assertFalse(self.fixture['nativeUploadCap'])
            uploaded = self.fixture_command('thumbnail-upload')
            self.assertEqual((uploaded['attachments'], uploaded['objects']), (1, 5))
            for key in ('nativeRestUpload', 'syntheticPng', 'canonicalOwnerUnchanged'):
                self.assertTrue(uploaded[key])
            before = self.fixture_command('inspect')
            self.assertEqual((before['counter'], before['objects'], len(before['attachments'])), (0, 5, 1))
            self.assertEqual(before['pendingStates'][str(before['attachments'][0])], 'pending')
            proof = self.fixture_command('thumbnail-qualify')
            self.assertEqual((proof['canonicalWrites'], proof['counterDelta'], proof['v1CardCount'], proof['v2CardCount'], proof['v3CardCount']), (4, 4, 1, 1, 1))
            for key in ('thumbnailMode', 'pendingPromoted', 'revisionRoundtrip', 'ordinaryLinkRoundtrip', 'projectionMatch',
                        'invalidRolledBack', 'nativeKsesFixedPoint', 'datesPreserved', 'inventoryUnchanged'):
                self.assertTrue(proof[key], 'Owned thumbnail proof incomplete')
            self.assertEqual((proof['externalRequests'], proof['s3Writes']), (0, 0))
            self.assertEqual(proof['revisionThumbnailCount'], 1)
            after = self.fixture_command('inspect')
            self.assertEqual((after['counter'], after['objects'], after['attachments']), (4, 5, before['attachments']))
            self.assertEqual(after['inventoryHash'], before['inventoryHash'])
            self.assertEqual(after['pendingStates'][str(before['attachments'][0])], 'saved')
        finally:
            cleanup = self.fixture_command('cleanup')
            self.assertEqual(cleanup['residual'], {'users': 0, 'posts': 0, 'media': 0, 'projections': 0, 'options': 0, 's3Objects': 0})


if __name__ == '__main__':
    unittest.main(verbosity=2)
