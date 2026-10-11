"""Offline ownership protocol for the dedicated draft-only pilot fixture.

Uses pinned PHP/WordPress with network disabled and a synthetic transactional
port. This module never provisions stage accounts or changes service gates.
"""
import pathlib
import unittest
from tests import test_domain


class WritePilotOwnership(unittest.TestCase):
    def test_owned_transactional_protocol(self):
        test_domain.DomainTests.run_php(
            self, 'next-cms-write-pilot.php',
            'Next CMS write pilot 147 assertions passed')

    def test_private_credentials_are_not_journal_fields(self):
        root = pathlib.Path(__file__).resolve().parents[1]
        source = (root / 'scripts/fixtures/next-cms-write-pilot.php').read_text()
        journal = source[source.index('private static function state()'):
                         source.index('private static function persist(')]
        self.assertNotIn('sealedCookie', journal)
        self.assertNotIn('cookieValue', journal)
        self.assertNotIn('password', journal)
        self.assertNotIn('tokenHash', journal)
        self.assertNotIn('putenv(', source)
        self.assertNotIn('Weact\\Storage', source)
        self.assertNotIn('CREATE TABLE', source)
        self.assertIn("getenv('WEACT_NEXT_CMS_WRITE_SCOPE')==='disabled'", source)
        self.assertIn("'httpValidated'=>false", source)
        self.assertIn("'storageWrites'=>0", source)
        self.assertNotIn("'session'=>", source[source.index('public static function execute('):
                                             source.index('public static function issueSession(')])
