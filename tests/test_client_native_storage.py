"""Offline server scope regressions. No native DB, service, user or post writes."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class ClientNativeStorageTests(unittest.TestCase):
    def scenario(self, name):
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
            '-v', f'{ROOT}:/app:ro', IMAGE, '/app/tests/php/client-native-storage.php', name],
            capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Client native storage scenario passed:', result.stdout)

    def test_explicit_null_category_and_kind(self): self.scenario('null-category')
    def test_explicit_null_metadata_envelope(self): self.scenario('null-meta')
    def test_protected_native_metadata_delete(self): self.scenario('protected-delete')
    def test_new_rest_press_before_projection_sync(self): self.scenario('press-initialize')
    def test_intrinsic_native_scope_identity(self): self.scenario('native-scope')
    def test_intrinsic_revision_and_autosave_parent(self): self.scenario('native-revision')
    def test_intrinsic_soft_trash_and_hard_delete(self): self.scenario('native-delete')
    def test_native_metadata_by_mid(self): self.scenario('native-mid')
    def test_create_only_own_autodraft_saved_once(self): self.scenario('create-once')
    def test_asset_validation_at_all_storage_gateways(self): self.scenario('native-assets')
    def test_authorized_move_order_and_source_fallback(self): self.scenario('native-move')
    def test_native_attachment_parent_preservation(self): self.scenario('native-attachment-parent')


if __name__ == '__main__': unittest.main(verbosity=2)
