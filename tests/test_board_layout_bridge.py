import pathlib, subprocess, unittest

class BoardLayoutBridgeTests(unittest.TestCase):
 def test_native_board_layout_settings(self):
  root = pathlib.Path(__file__).resolve().parents[1]
  result = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/board-layout-bridge.php'], capture_output=True, text=True, timeout=90)
  self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
  self.assertRegex(result.stdout, r'Board layout bridge \d+ assertions passed')
  self.assertEqual(result.stderr, '')
 def test_bootstrap_head_empty_405(self):
  root = pathlib.Path(__file__).resolve().parents[1]
  result = subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309','tests/php/board-layout-bridge.php','--bootstrap-head'], capture_output=True, text=True, timeout=90)
  self.assertEqual(result.returncode, 0, result.stderr)
  self.assertEqual(result.stdout, 'Board bootstrap HEAD empty 405 passed\n')
  self.assertEqual(result.stderr, '')
