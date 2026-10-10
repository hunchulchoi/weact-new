"""Offline CP89 schedule parser, isolated native policy and atomic ledger contracts."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'


class NativeScheduleTests(unittest.TestCase):
    def contract(self, script, marker):
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', str(ROOT)+':/app:ro', '-w', '/app', IMAGE, 'tests/php/'+script],
                                capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, 'Offline schedule contract failed: '+script)
        self.assertIn(marker, result.stdout)

    def test_plain_input_without_popup_period_limit(self):
        self.contract('next-cms-schedule-input.php', 'Schedule input')

    def test_isolated_schedule_authority_atomicity_and_replay(self):
        self.contract('next-cms-schedules.php', 'Native schedules')


if __name__ == '__main__': unittest.main(verbosity=2)
