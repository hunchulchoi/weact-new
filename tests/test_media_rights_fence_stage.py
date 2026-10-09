"""Real wpdb NULL rights CAS on one owned metadata-only stage fixture.

Run serially after other stage mutations finish. No S3/animal/gallery writes.
"""
import os
import pathlib
import subprocess
import unittest
import uuid


class MediaRightsFenceStageTests(unittest.TestCase):
    def test_nullable_snapshot_cas_and_operator_review_preservation(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        if os.getenv('WEACT_STAGE_TEST_ALLOW') != '1' or not (root / '.env.runtime').is_file():
            self.skipTest('Explicit stage fixture opt-in required')
        result = subprocess.run([
            'docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
            'run', '--rm', '-T', '--no-deps', '-e', 'WEACT_STAGE_TEST_ALLOW=1',
            '-e', 'WEACT_TEST_RUN_ID=' + str(uuid.uuid4()),
            'wpcli', 'eval-file', '/workspace/tests/php/media-rights-fence-stage.php'],
            cwd=root, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, 'Media rights stage fixture failed; inspect owned fixture')
        self.assertRegex(result.stdout, r'media rights stage fence assertions passed: [1-9][0-9]*')


if __name__ == '__main__':
    unittest.main(verbosity=2)
