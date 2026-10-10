"""Opt-in link-card native writer/revision proof using the exact owned CP63 seed."""
import json
import os
import pathlib
import re
import subprocess
import unittest
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
ENABLED = os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1' and os.environ.get('WEACT_NEXT_CMS_LINK_CARD_TEST_ALLOW') == '1'


def fixture_output(raw, marker, run):
    try:
        rows = [line[len(marker):] for line in raw.splitlines() if line.startswith(marker)]
        if len(rows) != 1 or str(uuid.UUID(run, version=4)) != run:
            raise ValueError()
        result = json.loads(rows[0])
        if not isinstance(result, dict) or result.get('run') != run:
            raise ValueError()
        return result
    except Exception:
        raise AssertionError('Owned link-card protocol failed') from None


class LinkCardProtocol(unittest.TestCase):
    def test_exact_run_required(self):
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output('M=' + json.dumps({'run': run}), 'M=', run)['run'], run)

    def test_ambiguous_or_unowned_output_refused(self):
        run = str(uuid.uuid4())
        for raw in ('', 'M={}', ('M=' + json.dumps({'run': run}) + '\n') * 2, 'M=' + json.dumps({'run': str(uuid.uuid4())})):
            with self.assertRaisesRegex(AssertionError, '^Owned link-card protocol failed$'):
                fixture_output(raw, 'M=', run)


@unittest.skipUnless(ENABLED, 'Owned stage opt-in required')
class LinkCardStage(unittest.TestCase):
    def operation(self, mode):
        name = 'next-cms-table-save.php' if mode == 'cleanup' else 'next-cms-link-card-save.php'
        marker = 'WEACT_NEXT_CMS_LINK_CARD_JSON=' if mode == 'qualify' else 'WEACT_NEXT_CMS_TABLE_SAVE_JSON='
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime', 'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_LINK_CARD_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_TABLE_SAVE_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1', '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=fixture', '-e', 'WEACT_NEXT_CMS_TABLE_SAVE_RUN=' + self.run,
                '-e', 'WEACT_NEXT_CMS_LINK_CARD_METADATA=' + ('1' if getattr(self, 'metadata', False) else '0'),
                '-e', 'WEACT_NEXT_CMS_LINK_CARD_ZERO_GMT=' + ('1' if getattr(self, 'zero_gmt', False) else '0'),
                '-e', 'WEACT_NEXT_CMS_TABLE_SAVE_MODE=' + mode, 'wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/' + name + '";']
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=150)
        except Exception:
            raise AssertionError('Owned link-card transport failed: ' + mode) from None
        check = re.search(r'Owned link-card (?:fixture refused at check [0-9]+|writer code [A-Z_]+)', result.stdout + result.stderr)
        self.assertEqual(result.returncode, 0, 'Owned link-card operation failed: ' + mode + (': ' + check[0] if check else ''))
        return fixture_output(result.stdout, marker, self.run)

    def test_native_save_projection_and_selected_revision_restore(self):
        self.run = str(uuid.uuid4())
        try:
            self.operation('create')  # private cookie remains in memory, never printed or saved
            proof = self.operation('qualify')
            self.assertEqual((proof['canonicalWrites'], proof['counterDelta'], proof['cardCount']), (4, 4, 2))
            for key in ('revisionRoundtrip', 'ordinaryLinkRoundtrip', 'projectionMatch', 'invalidRolledBack', 'nativeKsesFixedPoint'):
                self.assertTrue(proof[key])
            self.assertEqual((proof['externalRequests'], proof['s3Writes']), (0, 0))
        finally:
            clean = self.operation('cleanup')
            self.assertEqual(clean['residual'], {'users': 0, 'posts': 0, 'media': 0, 'projections': 0, 'options': 0, 's3Objects': 0})

    def test_metadata_mixed_cards_projection_and_selected_revision_restore(self):
        self.run = str(uuid.uuid4())
        self.metadata = True
        try:
            self.operation('create')
            proof = self.operation('qualify')
            self.assertEqual((proof['canonicalWrites'], proof['counterDelta'], proof['cardCount']), (4, 4, 2))
            self.assertEqual((proof['v1CardCount'], proof['v2CardCount']), (1, 1))
            for key in ('metadataMode', 'descriptionRoundtrip', 'fetchedAtRoundtrip', 'metadataRevisionRoundtrip',
                        'malformedMetadataRolledBack', 'ordinaryLinkRoundtrip', 'projectionMatch', 'nativeKsesFixedPoint'):
                self.assertTrue(proof[key])
            self.assertEqual((proof['externalRequests'], proof['s3Writes']), (0, 0))
        finally:
            clean = self.operation('cleanup')
            self.assertEqual(clean['residual'], {'users': 0, 'posts': 0, 'media': 0, 'projections': 0, 'options': 0, 's3Objects': 0})

    def test_zero_gmt_draft_preserves_date_and_protects_unsupported_history(self):
        self.run = str(uuid.uuid4())
        self.zero_gmt = True
        try:
            self.operation('create')
            proof = self.operation('qualify')
            self.assertEqual((proof['canonicalWrites'], proof['counterDelta']), (1, 1))
            self.assertTrue(proof['datesPreserved'])
            self.assertTrue(proof['unsupportedHistoryProtected'])
            self.assertEqual(proof['externalRequests'], 0)
        finally:
            clean = self.operation('cleanup')
            self.assertEqual(clean['residual'], {'users': 0, 'posts': 0, 'media': 0, 'projections': 0, 'options': 0, 's3Objects': 0})
