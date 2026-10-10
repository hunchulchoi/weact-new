"""Offline native name writer contract; does not enable stage writes."""
import pathlib
import subprocess
import unittest


class DomainAnimalNameTests(unittest.TestCase):
    def test_native_name_transaction_and_replay(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/domain-animal-name.php',
        ], capture_output=True, text=True, timeout=90)
        failures = [line for line in result.stdout.splitlines() if line.startswith('FAIL ')]
        self.assertEqual(result.returncode, 0, '\n'.join(failures) or 'Native name contract failed')
        self.assertRegex(result.stdout, r'native animal name contract assertions passed: \d+ assertions')


if __name__ == '__main__':
    unittest.main(verbosity=2)
