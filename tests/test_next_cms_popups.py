"""Offline CP87 popup parser, native permissions and atomic fixture ledger contracts."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class NativePopupTests(unittest.TestCase):
    def contract(self, script, marker):
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', str(ROOT)+':/app:ro', '-w', '/app', IMAGE, 'tests/php/'+script],
                                capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Offline popup contract failed: '+script)
        self.assertIn(marker, result.stdout)

    def test_plain_input_and_exact_json(self):
        self.contract('next-cms-popup-input.php', 'Popup input')

    def test_native_collection_authority_atomicity_and_replay(self):
        self.contract('next-cms-popups.php', 'Native popups')


if __name__ == '__main__': unittest.main(verbosity=2)
