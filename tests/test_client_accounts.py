"""Actual PHP account/policy service under an offline WordPress model."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class ClientAccountsTests(unittest.TestCase):
    def test_actual_core_metadata_by_mid_protection_offline(self):
        result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php',
                               '-v',str(ROOT)+':/app:ro','-w','/app',
                               'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
                               'tests/php/client-accounts-mid.php'],capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
    def test_offline_permissions_ui_contract(self):
        result=subprocess.run(['node',str(ROOT/'tests/client-permissions.test.js')],capture_output=True,text=True,timeout=15)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
    def test_offline_account_and_permissions_authorization(self):
        result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php',
                               '-v',str(ROOT)+':/app:ro','-w','/app',
                               'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
                               'tests/php/client-accounts.php'],capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)


if __name__=='__main__':unittest.main()
