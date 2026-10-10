"""Default CMS analyzer native curl path; no socket or WordPress bootstrap."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class CmsSearchNativeNoriTests(unittest.TestCase):
    def test_default_runtime_uses_native_transport(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", str(ROOT)+":/app:ro", "-w", "/app", IMAGE,
            "tests/php/cms-search-native-nori.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "CMS default native Nori contract failed")
        self.assertRegex(result.stdout, r"^CMS search assertions passed: \d+\nCMS native Nori runtime assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")


if __name__ == "__main__":
    unittest.main(verbosity=2)
