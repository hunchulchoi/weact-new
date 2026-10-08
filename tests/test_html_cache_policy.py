import unittest
import test_domain


class HtmlCachePolicyTests(unittest.TestCase):
    def test_cache_policy(self):
        test_domain.DomainTests.run_php(self, 'html-cache-policy.php', 'html cache policy assertions passed')
