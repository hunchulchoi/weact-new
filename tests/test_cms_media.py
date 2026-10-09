"""Offline CMS attachment pipeline, public board images and access fences."""
import unittest
from tests import test_domain


class CmsMediaTests(unittest.TestCase):
    def test_offload_and_authorization(self):
        test_domain.DomainTests.run_php(self, 'cms-media.php', 'cms media assertions passed')
