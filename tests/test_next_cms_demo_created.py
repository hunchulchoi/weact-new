"""Pinned offline created-owner scope model; no actual Stage/database acceptance."""
import unittest
from tests import test_domain

class DemoCreated(unittest.TestCase):
    def test_created_owner_cas_replay_and_fresh_read_fences(self):
        test_domain.DomainTests.run_php(self,'next-cms-demo-created.php','Next CMS demo created 107 assertions passed')
