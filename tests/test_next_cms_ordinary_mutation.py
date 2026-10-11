"""Pinned synthetic ordinary CMS saves; not Stage acceptance."""
import unittest
from tests import test_domain
class OrdinaryMutation(unittest.TestCase):
 def test_save_only(self):
  test_domain.DomainTests.run_php(self, 'next-cms-ordinary-mutation.php', 'Next CMS ordinary mutation')
