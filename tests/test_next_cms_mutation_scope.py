"""Synthetic pinned native scope fences; no Stage or database acceptance."""
import unittest
from tests import test_domain


class MutationScope(unittest.TestCase):
    def test_current_scope_and_atomic_rollback(self):
        test_domain.DomainTests.run_php(
            self, 'next-cms-mutation-scope.php',
            'Next CMS mutation scope 47 assertions passed')
