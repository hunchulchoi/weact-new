"""Pinned synthetic Next HTTP ports; no Stage/account/DB/S3 operations."""
from tests import test_domain
import unittest

class PrivateDraftHttp(unittest.TestCase):
    def test_fixed_owned_next_roundtrip(self):
        test_domain.DomainTests.run_php(self,'next-cms-private-draft-http.php','Private CMS draft HTTP ')

if __name__=='__main__':
    unittest.main()
