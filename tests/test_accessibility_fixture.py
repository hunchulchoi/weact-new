"""Offline lifecycle coverage for dedicated accessibility review fixtures."""
import os
import subprocess
import unittest
from unittest.mock import patch

try:
    import test_accessibility as subject
except ModuleNotFoundError:
    from tests import test_accessibility as subject

ANIMAL = '33333333-3333-4333-8333-333333333333'
CONTENT = '44444444-4444-4444-8444-444444444444'
OUTPUT = f'WEACT_TEST_ANIMAL={ANIMAL}\nWEACT_TEST_CONTENT={CONTENT}\n'


class AccessibilityFixtureTests(unittest.TestCase):
    def run_mock(self):
        return patch.object(subprocess, 'run', side_effect=[
            subprocess.CompletedProcess([], 0, OUTPUT, ''),
            subprocess.CompletedProcess([], 0, 'public-contents cleanup done\n', '')])

    def test_fixture_lifecycle_reuses_scoped_helper(self):
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1'}), \
                patch.object(subject.pathlib.Path, 'is_file', return_value=True), self.run_mock() as run:
            with subject.a11y_review_fixture() as rows:
                self.assertEqual(rows, {'ANIMAL': ANIMAL, 'CONTENT': CONTENT})
                self.assertEqual(run.call_count, 1)
            self.assertEqual(run.call_count, 2)
            setup, cleanup = [call.args[0] for call in run.call_args_list]
            self.assertIn('WEACT_TEST_MODE=setup', setup)
            self.assertIn('WEACT_TEST_MODE=cleanup', cleanup)
            self.assertIn('WEACT_TEST_UUID=' + ANIMAL, cleanup)
            setup_run = next(arg for arg in setup if arg.startswith('WEACT_TEST_RUN_ID='))
            self.assertIn(setup_run, cleanup)
            self.assertEqual(setup[-1], '/workspace/tests/php/public-contents-integration.php')
            self.assertTrue(run.call_args.kwargs['capture_output'])

    def test_axe_failure_still_cleans_own_rows(self):
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1'}), \
                patch.object(subject.pathlib.Path, 'is_file', return_value=True), self.run_mock() as run:
            with self.assertRaisesRegex(AssertionError, 'axe violation'):
                with subject.a11y_review_fixture():
                    raise AssertionError('axe violation')
            self.assertEqual(run.call_count, 2)

    def test_missing_opt_in_never_invokes_cli(self):
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '0'}), \
                patch.object(subprocess, 'run') as run:
            with self.assertRaises(unittest.SkipTest):
                with subject.a11y_review_fixture():
                    self.fail('Missing opt-in accepted')
            run.assert_not_called()

    def test_setup_error_does_not_expose_upstream_diagnostics(self):
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1'}), \
                patch.object(subject.pathlib.Path, 'is_file', return_value=True), \
                patch.object(subprocess, 'run', return_value=subprocess.CompletedProcess([], 1, 'secret', 'password=unsafe')):
            with self.assertRaisesRegex(AssertionError, '^Accessibility fixture setup failed$'):
                with subject.a11y_review_fixture():
                    self.fail('Failed setup accepted')

    def test_incomplete_content_marker_cleans_known_animal(self):
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1'}), \
                patch.object(subject.pathlib.Path, 'is_file', return_value=True), \
                patch.object(subprocess, 'run', side_effect=[
                    subprocess.CompletedProcess([], 0, f'WEACT_TEST_ANIMAL={ANIMAL}\n', ''),
                    subprocess.CompletedProcess([], 0, 'public-contents cleanup done\n', '')]) as run:
            with self.assertRaisesRegex(AssertionError, '^Accessibility fixture identity missing$'):
                with subject.a11y_review_fixture():
                    self.fail('Missing content identity accepted')
            self.assertEqual(run.call_count, 2)
            self.assertIn('WEACT_TEST_UUID=' + ANIMAL, run.call_args.args[0])

    def test_cleanup_error_is_generic(self):
        with patch.dict(os.environ, {'WEACT_STAGE_TEST_ALLOW': '1'}), \
                patch.object(subject.pathlib.Path, 'is_file', return_value=True), \
                patch.object(subprocess, 'run', side_effect=[
                    subprocess.CompletedProcess([], 0, OUTPUT, ''),
                    subprocess.CompletedProcess([], 1, 'secret', 'password=unsafe')]):
            with self.assertRaisesRegex(AssertionError, '^Accessibility fixture cleanup failed$'):
                with subject.a11y_review_fixture():
                    pass


if __name__ == '__main__':
    unittest.main()
