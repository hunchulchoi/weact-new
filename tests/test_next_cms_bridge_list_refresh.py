"""Offline session and permission fences after CMS list/menu enumeration."""
import unittest
from tests import test_domain


class NextCmsBridgeListRefreshTests(unittest.TestCase):
    def test_private_list_and_workspace_fresh_authority(self):
        test_domain.DomainTests.run_php(self, 'next-cms-bridge-list-refresh.php', 'Next CMS bridge list refresh 48 assertions passed')
