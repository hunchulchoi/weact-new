"""Unregistered native HTTP lifecycle, synthetic network-disabled composition."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeSearchHttpRuntimeTests(unittest.TestCase):
    def test_real_components_and_owned_readonly_lifecycle(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE,
            "tests/php/native-search-http-runtime.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native HTTP runtime contract failed")
        self.assertRegex(result.stdout, r"^Native search HTTP runtime assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")
