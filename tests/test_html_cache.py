import pathlib
import sys
import unittest

TESTS_DIR = pathlib.Path(__file__).resolve().parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))

import test_domain


class HtmlCacheUnitContractTests(unittest.TestCase):
    def test_html_cache_contract(self):
        test_domain.DomainTests.run_php(
            self,
            'html-cache.php',
            'html cache contract assertions passed'
        )


if __name__ == '__main__':
    unittest.main(verbosity=2)
