import unittest
from tests import test_domain
class CollectionObservationTests(unittest.TestCase):
    def test_every_collected_projection_passes_php_domain(self):
        test_domain.DomainTests.run_php(self,'collection-observations.php','collection real observation 155 validation passed')
if __name__=='__main__':unittest.main(verbosity=2)
