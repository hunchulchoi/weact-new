import unittest
from tests import test_domain
class CollectionPlanTests(unittest.TestCase):
    def test_strict_source_and_domain_projection(self):
        test_domain.DomainTests.run_php(self, 'collection-plan.php', 'collection plan 22 assertions passed')
if __name__ == '__main__': unittest.main(verbosity=2)
