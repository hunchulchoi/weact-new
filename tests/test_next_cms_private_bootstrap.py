"""Pinned synthetic bootstrap only. No WordPress database/network or clone install."""
import pathlib
import subprocess
import unittest
from tests import test_domain

class PrivateBootstrap(unittest.TestCase):
    def test_real_native_init_callbacks_and_explicit_private_guard(self):
        test_domain.DomainTests.run_php(self,'next-cms-private-bootstrap.php','Private CMS fixture bootstrap ')

    def test_actual_pinned_core_admin_init_update_callbacks(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        for image in (
            'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309',
            'wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a',
        ):
            with self.subTest(image=image):
                result=subprocess.run(['docker','run','--rm','--network','none','--read-only','--entrypoint','php',
                    '-e','WEACT_BOOTSTRAP_TEST_CORE_UPDATES=1','-v',str(root)+':/app:ro','-w','/app',image,
                    'tests/php/next-cms-private-bootstrap.php'],capture_output=True,text=True,timeout=30)
                self.assertEqual(result.returncode,0,result.stdout+result.stderr)
                self.assertIn('Private pinned core startup ',result.stdout)

    def test_cron_must_be_defined_boolean_true(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        for mode in ('missing','false','string'):
            with self.subTest(mode=mode):
                result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-e','WEACT_BOOTSTRAP_TEST_CRON='+mode,'-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a','tests/php/next-cms-private-bootstrap.php'],capture_output=True,text=True,timeout=30)
                self.assertEqual(result.returncode,0,result.stdout+result.stderr)
                self.assertIn('Private cron guard passed',result.stdout)
