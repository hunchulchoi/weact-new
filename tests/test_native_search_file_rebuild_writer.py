"""Full rebuild into owned synthetic temporary files; no remote DB or index."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class NativeSearchFileRebuildWriterTests(unittest.TestCase):
    def test_full_validated_corpus_terminal_file_cas(self):
        result = subprocess.run([
            "docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
            "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE,
            "tests/php/native-search-file-rebuild-writer.php",
        ], capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, "Native full file rebuild contract failed")
        self.assertRegex(result.stdout, r"^Native file rebuild writer assertions passed: \d+\n$")
        self.assertEqual(result.stderr, "")
