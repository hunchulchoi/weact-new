"""Actual readonly Docker bind mount, using only a disposable synthetic snapshot."""
import os
import pathlib
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'

class NativeSearchFileSnapshotReadonlyTests(unittest.TestCase):
    def run_php(self, directory, mode, readonly):
        return subprocess.run([
            'docker', 'run', '--rm', '--network', 'none', '--read-only',
            '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
            '--entrypoint', 'php',
            '-v', str(ROOT) + ':/app:ro',
            '-v', directory + ':/fixture:' + ('ro' if readonly else 'rw'),
            '-w', '/app', IMAGE, 'tests/php/native-search-file-snapshot-readonly.php', mode,
        ], capture_output=True, text=True, timeout=30)

    def test_load_from_actual_readonly_mount_and_no_lock_creation(self):
        (ROOT / 'artifacts').mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='weact-search-readonly-', dir=ROOT / 'artifacts') as directory:
            os.chmod(directory, 0o700)
            prepared = self.run_php(directory, 'prepare', False)
            self.assertEqual(prepared.returncode, 0, prepared.stdout + prepared.stderr)
            snapshot = pathlib.Path(directory, 'native-search-snapshot.json')
            lock = pathlib.Path(directory, '.native-search-snapshot.lock')
            before = snapshot.read_bytes()
            loaded = self.run_php(directory, 'load', True)
            self.assertEqual(loaded.returncode, 0, loaded.stdout + loaded.stderr)
            self.assertEqual(loaded.stdout, 'Readonly snapshot load passed\n')
            self.assertEqual(loaded.stderr, '')
            self.assertEqual(snapshot.read_bytes(), before)
            refused = self.run_php(directory, 'missing-lock', False)
            self.assertEqual(refused.returncode, 0, refused.stdout + refused.stderr)
            self.assertEqual(refused.stdout, 'Missing lock refusal without creation passed\n')
            self.assertEqual(refused.stderr, '')
            self.assertFalse(lock.exists())
            self.assertEqual(snapshot.read_bytes(), before)
