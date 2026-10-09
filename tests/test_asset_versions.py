"""Content versions prevent stale browser/CDN CSS across releases."""
import unittest
from tests import test_domain


class AssetVersionTests(unittest.TestCase):
    def test_content_versions_and_render_cache(self):
        test_domain.DomainTests.run_php(self, 'asset-versions.php', 'asset version assertions passed')
