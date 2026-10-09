"""Native plugin control flow modeled offline; no installed WordPress or services."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class CmsSearchIndexTests(unittest.TestCase):
    def scenario(self, name):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE,
            'tests/php/cms-search-index.php', name,
        ], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('CMS search index assertions passed', result.stdout)

    def test_native_fixture_refuses_missing_opt_in_and_wrong_prefix_before_writes(self):
        for environment, setup in [([], ''), ([
            '-e', 'WEACT_SEARCH_TEST_ALLOW=1', '-e', 'WEACT_DATA_SCOPE=weact-new',
            '-e', 'WEACT_TEST_RUN_ID=11111111-1111-4111-8111-111111111111',
        ], '$wpdb=(object)["prefix"=>"wrong_"];function wp_get_environment_type(){return "staging";}')]:
            code = setup + 'try{require "/app/scripts/search/native-smoke.php";}catch(RuntimeException $e){echo $e->getMessage();exit(0);}exit(1);'
            result = subprocess.run([
                'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                *environment, '-v', f'{ROOT}:/app:ro', IMAGE, '-r', code,
            ], capture_output=True, text=True, timeout=30)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(result.stdout, 'Explicit native search fixture scope required')

    def test_native_refetch_uses_prepared_clone_without_persisting_tokens(self): self.scenario('prepared')
    def test_analysis_outage_preserves_old_rows_and_marker_before_delete(self): self.scenario('outage')
    def test_nonpublic_native_types_clear_index_and_marker_without_network(self): self.scenario('private')
    def test_fresh_changes_before_and_after_index_refuse_marker(self): self.scenario('races')
    def test_author_change_same_modified_second_invalidates_digest(self): self.scenario('author')
    def test_sql_error_hidden_by_native_metadata_cleanup_refuses_marker(self): self.scenario('sql')
    def test_force_failure_invalidates_previously_matching_marker(self): self.scenario('force')
    def test_native_index_refusal_and_marker_write_failure_release_lock(self): self.scenario('failures')
    def test_owned_lock_release_live_lock_and_expired_compare_and_swap(self): self.scenario('locks')
    def test_public_saves_enqueue_bounded_retries_without_remote_analysis(self): self.scenario('queue')
    def test_fresh_query_fences_scope_and_safe_native_links(self): self.scenario('query')


if __name__ == '__main__': unittest.main(verbosity=2)
