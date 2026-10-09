"""Incremental CMS entrypoint keeps validated batches separate from initial seed."""
import pathlib,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class CmsIncrementalContractTests(unittest.TestCase):
 def test_press_is_validated_before_runtime_and_photo_sampling_remains_bounded(self):
  source=(ROOT/'scripts/migration/import-cms.php').read_text()
  validation=(ROOT/'wp-content/plugins/weact-core/src/CmsImport.php').read_text()
  self.assertIn("'/base/board/press_read.php'=>['19','story']",validation)
  self.assertLess(source.index('CmsImport::postBatch'),source.index('wp_insert_post'))
  self.assertIn("array_slice($r['media_urls']??[],0,2)",source)
 def test_incremental_input_is_prevalidated_and_initial_seed_stays_separate(self):
  source=(ROOT/'scripts/migration/import-cms.php').read_text()
  self.assertIn('WEACT_CMS_POSTS_FILE',source)
  self.assertIn('CmsImport::postBatch',source)
  self.assertLess(source.index('CmsImport::postBatch'),source.index('wp_set_current_user'))
  self.assertIn("if(!$incremental)",source)
  self.assertIn("'_weact_cms_content_quality'",source)
  self.assertIn('usleep(2200000)',source)
  self.assertIn("'_weact_cms_import_source_url'",source)
  self.assertIn("'relation'=>'OR'",source)
  self.assertIn('$incremental=$postsFile!==false',source)
  self.assertIn('is_link($postsFile)',source)
  self.assertIn('is_file($postsFile)',source)
  self.assertIn('16777216',source)
  self.assertIn("get_post_meta($candidate->ID,'_weact_source_observed_at',true)===$r['observed_at']",source)
  self.assertIn("get_post_meta($candidate->ID,'_weact_content_kind',true)===$r['kind']",source)
 def test_scoped_consistent_backup_has_no_user_or_secret_tables(self):
  source=(ROOT/'scripts/migration/backup-cms.php').read_text()
  for marker in ['staging','weact-new','weactnew_','START TRANSACTION WITH CONSISTENT SNAPSHOT','ROLLBACK','CmsMedia::META']:
   self.assertIn(marker,source)
  self.assertNotIn('SELECT * FROM {$wpdb->prefix}users',source)
  self.assertNotIn('SELECT * FROM {$wpdb->prefix}options',source)
 def test_report_tracks_incremental_completeness_and_duplicates(self):
  source=(ROOT/'scripts/migration/cms-report.php').read_text()
  for key in ['story_kinds','content_quality','incomplete_imports','duplicate_import_sources']:
   self.assertIn(key,source)
if __name__=='__main__':unittest.main(verbosity=2)
