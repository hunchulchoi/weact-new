"""CP82 shared animal state history: pinned PHP, no network or real database."""
import pathlib
import subprocess
import unittest


class NextCmsAnimalHistoryRepositoryTests(unittest.TestCase):
    def test_authorized_read_only_history_and_native_route_contract(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        result = subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', str(root) + ':/app:ro', '-w', '/app',
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'tests/php/domain-animal-history-repository.php',
        ], capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Offline animal history repository behavior failed')
        self.assertRegex(result.stdout, r'Animal history repository \d+ assertions passed')


if __name__ == '__main__': unittest.main()
