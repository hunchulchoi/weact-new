"""Run framework-independent PHP domain tests with the pinned CMS runtime."""
import pathlib
import subprocess
import unittest


class DomainTests(unittest.TestCase):
    def run_php(self, script, expected):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/' + script], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(expected, result.stdout)

    def test_domain_suite(self):
        self.run_php('domain.php', 'domain assertions passed')

    def test_schema_prefix_isolation(self):
        self.run_php('schema-prefix.php', 'schema prefix assertions passed')

    def test_public_theme_interactions(self):
        self.run_php('theme.php', 'theme interaction assertions passed')

    def test_repository_contract(self):
        self.run_php('repository-contract.php', 'repository contract assertions passed')

    def test_external_video_validation(self):
        self.run_php('external-video.php', 'external video assertions passed')

    def test_gallery_responsive_sizes(self):
        self.run_php('gallery.php', 'gallery responsive assertions passed')

    def test_image_pipeline_validation(self):
        self.run_php('image-processor.php', 'image processor assertions passed')

    def test_storage_signature_vector(self):
        self.run_php('storage-signature.php', 'storage signature assertions passed')

    def test_stage_storage_configuration(self):
        self.run_php('storage-config.php','stage storage configuration assertions passed')

    def test_admin_screen_contract(self):
        self.run_php('admin.php','admin screen assertions passed')


if __name__ == '__main__':
    unittest.main(verbosity=2)
