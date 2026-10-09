"""Offline reuse guards for interrupted CMS imports; no database or S3 calls."""
import pathlib
import subprocess
import unittest


class CmsImportMediaTests(unittest.TestCase):
    def test_reuse_requires_exact_unfenced_valid_private_manifest(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{root}:/app:ro', '-w', '/app',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
            'tests/php/cms-import-media.php'], capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('CMS import media assertions passed:', result.stdout)

    def test_importer_applies_guard_before_any_reused_image_html(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        source = (root / 'scripts/migration/import-cms.php').read_text()
        self.assertTrue('CmsImportMedia.php' in source, 'Reuse helper must be loaded')
        self.assertIn('CmsImportMedia::existing($url)', source)
        self.assertNotIn('if($already){$attachmentId=$already[0]->ID;}', source)
        self.assertLess(source.index('CmsImportMedia::existing($url)'), source.index("wp_get_attachment_image_url($attachmentId,'large')"))
        self.assertIn("array_slice($r['media_urls']??[],0,2)", source)
        self.assertIn('usleep(2200000)', source)
        self.assertIn("get_post_meta($candidate->ID,'_weact_cms_import_fingerprint',true)===$fingerprint", source)


if __name__ == '__main__':
    unittest.main(verbosity=2)
