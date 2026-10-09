import unittest
import test_domain


class ImageCachePolicyTests(unittest.TestCase):
    def test_policy(self):
        test_domain.DomainTests.run_php(self, 'image-cache-policy.php', 'image cache policy assertions passed')
