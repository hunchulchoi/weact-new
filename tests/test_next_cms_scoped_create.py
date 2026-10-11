"""Offline native creation transaction plus real scope helper; no DB or network."""
import unittest
from tests import test_domain

class ScopedCreationTests(unittest.TestCase):
    def test_scope_and_new_owner_commit_together(self):
        test_domain.DomainTests.run_php(self, 'next-cms-scoped-create.php', 'Scoped CMS creation 15 assertions passed')
