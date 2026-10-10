"""Offline name input and trusted native repository hooks; no stage services."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class AnimalMutationContractTests(unittest.TestCase):
    def run_contract(self, script, marker):
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE, 'tests/php/' + script,
        ], capture_output=True, text=True)
        # PHP fixtures contain synthetic rows only; emit fixed failure labels.
        self.assertEqual(result.returncode, 0, f'Offline contract failed: {script}')
        self.assertIn(marker, result.stdout, f'Offline contract marker missing: {script}')

    def test_exact_name_input(self):
        self.run_contract('next-cms-animal-mutation-input.php', 'animal mutation input assertions passed')

    def test_locked_replay_and_transaction_fences(self):
        self.run_contract('repository-trusted-hooks.php', 'repository trusted hook assertions passed')


if __name__ == '__main__':
    unittest.main(verbosity=2)
