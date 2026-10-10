"""Offline native state writer contract; does not enable stage writes."""
import pathlib
import subprocess
import unittest


class DomainAnimalStateTests(unittest.TestCase):
    def test_native_state_transaction_and_replay(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/domain-animal-state.php',
        ], capture_output=True, text=True, timeout=90)
        failures = [line for line in result.stdout.splitlines() if line.startswith('FAIL ')]
        self.assertEqual(result.returncode, 0, '\n'.join(failures) or 'Native state contract failed')
        self.assertRegex(result.stdout, r'native animal state contract assertions passed: \d+ assertions')

    def test_native_state_detail_fresh_permission(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/domain-animal-state-detail.php'],capture_output=True,text=True,timeout=90)
        self.assertEqual(result.returncode,0,'Native state detail fence failed')
        self.assertRegex(result.stdout,r'^native state detail assertions passed: [0-9]+\n$')
        self.assertEqual(result.stderr,'')


if __name__ == '__main__':
    unittest.main(verbosity=2)
