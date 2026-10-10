"""Offline after-read authorization fencing for private history metadata."""
import unittest
from tests import test_domain


class NextCmsBridgeRevisionsRefreshTests(unittest.TestCase):
    def test_metadata_and_controlled_history_fresh_authority(self):
        test_domain.DomainTests.run_php(self, 'next-cms-bridge-revisions-refresh.php', 'Next CMS bridge revisions refresh 28 assertions passed')
