"""Offline canonical link-card thumbnail reference and media authorization."""
import unittest
from tests import test_domain


class NextCmsLinkThumbnailMediaTests(unittest.TestCase):
    def test_saved_reference_authorization_and_listing(self):
        test_domain.DomainTests.run_php(self, 'next-cms-link-card-thumbnail-media.php', 'Next CMS link thumbnail media 32 assertions passed')
