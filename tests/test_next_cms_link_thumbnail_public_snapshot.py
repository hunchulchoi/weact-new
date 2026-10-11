"""Synthetic current SQL snapshots for saved canonical card references."""
import unittest
from tests import test_domain


class LinkThumbnailPublicSnapshot(unittest.TestCase):
    def test_bounded_fresh_public_reference(self):
        test_domain.DomainTests.run_php(
            self, 'next-cms-link-card-thumbnail-media.php',
            'Next CMS link thumbnail snapshots 37 assertions passed')
