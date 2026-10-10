"""Offline immutable memory generations; no DB, analyzer or persistent index."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeSearchIndexSnapshotTests(unittest.TestCase):
    def test_bounded_memory_generation(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE,
            "tests/php/native-search-index-snapshot.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native memory index snapshot contract failed")
        self.assertRegex(result.stdout, r"^Native search index snapshot assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")
