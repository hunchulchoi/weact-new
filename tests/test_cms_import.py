"""CMS source conversion/validation using pinned real WordPress helpers offline."""
import pathlib
import subprocess
import unittest


class CmsImportTests(unittest.TestCase):
    def run_php(self, suite):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/cms-import.php', suite], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('CMS import ' + suite + ' assertions passed:', result.stdout)

    def test_real_wordpress_blocks_and_kses(self):
        self.run_php('blocks')

    def test_source_record_dates_fields_and_origin(self):
        self.run_php('records')

    def test_incremental_verified_post_batch(self):
        self.run_php('postbatch')


if __name__ == '__main__':
    unittest.main(verbosity=2)
