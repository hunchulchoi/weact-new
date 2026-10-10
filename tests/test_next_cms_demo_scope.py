"""Offline opt-in synthetic CMS reader isolation without a database or network."""
import unittest
from tests import test_domain


class NextCmsDemoScopeTests(unittest.TestCase):
    def test_scoped_reader_and_fresh_metadata_fences(self):
        test_domain.DomainTests.run_php(self, 'next-cms-demo-scope.php', 'Next CMS demo scope 111 assertions passed')
