"""Offline current-source candidate qualification; no WordPress, DB or index."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeSearchCandidateProjectorTests(unittest.TestCase):
    def test_current_native_candidates_without_wordpress_runtime(self):
        result = subprocess.run(
            ["docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
             "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE,
             "tests/php/native-search-candidate-projector.php"],
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, "Current candidate projector contract failed")
        self.assertRegex(result.stdout, r"native search candidate projector assertions passed: \d+")
