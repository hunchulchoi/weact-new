import unittest
from tests import test_domain

class HttpFixtureOwnership(unittest.TestCase):
    def test_title_edit_keeps_exact_actor_run_uuid_fences(self):
        test_domain.DomainTests.run_php(self, 'next-cms-http-fixture-title.php', 'HTTP fixture title ownership 11 assertions passed')
