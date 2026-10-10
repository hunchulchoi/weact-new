"""Bounded effects qualification; native private subprocess data stays in memory."""
import json
import os
import pathlib
import subprocess
import time
import unittest
import uuid

ROOT = pathlib.Path(__file__).resolve().parents[1]
MARKER = 'WEACT_NEXT_CMS_EFFECTS_JSON='
ENABLED = os.environ.get('WEACT_STAGE_TEST_ALLOW') == '1' and os.environ.get('WEACT_NEXT_CMS_EFFECTS_TEST_ALLOW') == '1'


def fixture_output(raw, run):
    try:
        lines = [line[len(MARKER):] for line in raw.splitlines() if line.startswith(MARKER)]
        if len(lines) != 1 or str(uuid.UUID(run, version=4)) != run:
            raise ValueError()
        data = json.loads(lines[0])
        if not isinstance(data, dict) or data.get('run') != run:
            raise ValueError()
        return data
    except Exception:
        raise AssertionError('Owned effects fixture protocol failed') from None


class EffectsProtocol(unittest.TestCase):
    def test_exact_fixture_marker_and_run(self):
        run = str(uuid.uuid4())
        self.assertEqual(fixture_output(MARKER + json.dumps({'run': run, 'count': 0}), run)['count'], 0)

    def test_invalid_or_duplicate_fixture_output_refused(self):
        run = str(uuid.uuid4())
        for raw in ('', MARKER + '{}', MARKER + json.dumps({'run': str(uuid.uuid4())}),
                    (MARKER + json.dumps({'run': run}) + '\n') * 2):
            with self.assertRaisesRegex(AssertionError, '^Owned effects fixture protocol failed$'):
                fixture_output(raw, run)


@unittest.skipUnless(ENABLED, 'Effects fixtures require root serialized opt-in')
class NextCmsEffectsStage(unittest.TestCase):
    def fixture(self, mode, *, action=None, payload=None):
        args = ['docker', 'compose', '--env-file', '.env', '--env-file', '.env.runtime',
                'run', '--rm', '-T', '--no-deps', '--user', '33:33',
                '-e', 'WEACT_STAGE_TEST_ALLOW=1', '-e', 'WEACT_NEXT_CMS_EFFECTS_TEST_ALLOW=1',
                '-e', 'WEACT_NEXT_CMS_BRIDGE_ENABLED=1',
                '-e', 'WEACT_NEXT_CMS_WRITE_SCOPE=' + ('disabled' if mode == 'disabled' else 'fixture'),
                '-e', 'WEACT_NEXT_CMS_EFFECTS_MODE=' + mode,
                '-e', 'WEACT_NEXT_CMS_EFFECTS_RUN=' + self.run]
        if action is not None:
            args += ['-e', 'WEACT_NEXT_CMS_EFFECTS_ACTION=' + action]
        if payload is not None:
            args += ['-e', 'WEACT_NEXT_CMS_EFFECTS_INPUT=' + json.dumps(payload)]
        args += ['wpcli', 'wp', 'eval', 'require "/workspace/scripts/fixtures/next-cms-effects.php";']
        self.phase = mode + (':' + action if action else '')
        print('Owned effects phase: ' + self.phase, flush=True)
        try:
            result = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=150)
        except Exception:
            raise AssertionError('Owned effects transport failed: ' + self.phase) from None
        self.assertEqual(result.returncode, 0, 'Owned effects operation failed: ' + self.phase)
        return fixture_output(result.stdout, self.run)

    def unchanged(self, before, after):
        self.assertEqual(after['canonicalHash'], before['canonicalHash'])
        self.assertEqual((after['counter'], after['revisionCount']), (before['counter'], before['revisionCount']))

    def completed(self, before, *, public):
        after = self.fixture('run')
        self.assertTrue(after['completed'])
        self.assertTrue(after['anonymousWorker'])
        self.unchanged(before, after)
        self.assertEqual(after['marker'], '')
        self.assertEqual(after['pending'], '')
        self.assertEqual(after['events'], [])
        self.assertEqual(after['public'], public)
        if public:
            self.assertTrue(after['digest'])
            self.assertGreater(after['indexRows'], 0)
        else:
            self.assertEqual(after['digest'], '')
            self.assertEqual(after['indexRows'], 0)
        duplicate = self.fixture('run')
        self.assertFalse(duplicate['completed'])
        self.unchanged(after, duplicate)
        self.assertEqual(duplicate['indexRows'], after['indexRows'])
        return after

    def test_committed_effects_recovery(self):
        self.run = str(uuid.uuid4())
        self.phase = 'setup'
        started = time.monotonic()
        proof = {'result': 'FAIL', 'cleanup': None, 's3Writes': 0, 'browserViews': 0,
                 'writes': 0, 'completedEffects': 0}
        try:
            draft = self.fixture('setup')
            self.assertTrue(draft['nativeCapsAbsent'])
            self.assertEqual((draft['counter'], draft['revisionCount']), (1, 1))
            self.assertEqual(draft['marker'], draft['version'])
            self.assertGreaterEqual(draft['schedulerFailures'], 1)
            proof['writes'] = 1

            wrong = self.fixture('wrong-fixture')
            self.assertTrue(wrong['wrongFixtureNoEffects'])
            self.unchanged(draft, wrong)

            disabled = self.fixture('disabled')
            self.assertTrue(disabled['disabledNoEffects'])
            self.unchanged(draft, disabled)

            repaired = self.fixture('repair')
            self.assertTrue(repaired['repaired'])
            self.assertEqual(repaired['marker'], draft['marker'])
            self.unchanged(draft, repaired)
            draft = self.completed(repaired, public=False)
            proof['completedEffects'] += 1

            public = self.fixture('write', action='publish')
            proof['writes'] += 1
            self.assertTrue(public['committed'])
            self.assertEqual(public['status'], 'publish')
            self.assertTrue(public['analyzerFailureInstalled'])
            self.assertEqual(public['analyzerFailures'], 0, 'Canonical writer only enqueues; no synchronous analyzer')
            failed = self.fixture('fail-run')
            self.assertFalse(failed['completed'])
            self.assertGreaterEqual(failed['analyzerFailures'], 1)
            self.assertGreaterEqual(failed['retryDelay'], 25)
            self.unchanged(public, failed)
            self.assertEqual(failed['marker'], public['version'])
            public = self.completed(failed, public=True)
            proof['completedEffects'] += 1
            self.assertTrue(self.fixture('search')['searchFound'])

            latest = self.fixture('write', action='save')
            proof['writes'] += 1
            self.assertNotEqual(latest['version'], public['version'])
            stale = self.fixture('stale-run', payload={'version': public['version']})
            self.assertFalse(stale['completed'])
            self.assertEqual(stale['marker'], latest['version'])
            self.unchanged(latest, stale)
            latest = self.fixture('ack-race')
            proof['writes'] += 1
            self.assertTrue(latest['ackRacePreservedNewest'])
            self.assertEqual(latest['ackRaceHits'], 1)
            self.assertFalse(latest['oldCompleted'])
            latest = self.completed(latest, public=True)
            proof['completedEffects'] += 1

            hidden = self.fixture('write', action='unpublish')
            proof['writes'] += 1
            self.assertEqual(hidden['status'], 'draft')
            self.assertGreater(hidden['indexRows'], 0, 'Deferred cleanup retains actual prior public terms')
            self.assertEqual(hidden['digest'], latest['digest'])
            self.assertFalse(self.fixture('search')['searchFound'], 'Current private state fences retained public index')
            busy = self.fixture('lock-run')
            self.assertFalse(busy['completed'])
            self.assertEqual(busy['marker'], hidden['version'])
            self.unchanged(hidden, busy)
            self.assertEqual(busy['indexRows'], hidden['indexRows'])
            self.assertEqual(busy['digest'], hidden['digest'])
            hidden = self.completed(busy, public=False)
            proof['completedEffects'] += 1
            self.assertFalse(self.fixture('search')['searchFound'])

            private = self.fixture('write', action='private')
            proof['writes'] += 1
            self.assertEqual(private['status'], 'private')
            repaired_private = self.fixture('repair')
            self.assertTrue(repaired_private['repaired'])
            self.assertEqual(repaired_private['status'], 'private')
            self.assertEqual(repaired_private['marker'], private['version'])
            self.unchanged(private, repaired_private)
            private = self.completed(repaired_private, public=False)
            proof['completedEffects'] += 1
            self.assertFalse(self.fixture('search')['searchFound'])
            draft = self.fixture('write', action='draft')
            proof['writes'] += 1
            final = self.completed(draft, public=False)
            proof['completedEffects'] += 1
            self.assertEqual(final['counter'], 7)
            self.assertEqual(final['revisionCount'], 13)
            proof.update(result='PASS', counter=final['counter'], revisions=final['revisionCount'],
                         schedulerFailureCommits=True, analyzerFailureRetry=True, missingEventRepair=True,
                         newestVersionWins=True, nonpublicLockBusyNoAck=True, publicSearch=True,
                         draftPrivateIndexRows=0, duplicateWorkerNoWrite=True, disabledNoEffects=True,
                         anonymousWorker=True)
            proof.update(ackCasRace=True, ackCasInjection='same-connection query callback before exact DELETE',
                         wrongFixtureNoEffects=True, writerAnalyzerCalls=0, privateMissingEventRepair=True)
        except Exception:
            proof['failurePhase'] = self.phase
            raise
        finally:
            try:
                cleanup = self.fixture('cleanup')
                proof['cleanup'] = cleanup['residual']
                self.assertEqual(cleanup['residual'], {'users': 0, 'posts': 0, 'media': 0, 'projections': 0, 'options': 0, 's3Objects': 0})
                self.assertEqual((cleanup['indexRows'], cleanup['cronEvents']), (0, 0))
                proof['ownedIndexRows'] = 0
                proof['ownedCronEvents'] = 0
            except Exception:
                proof['result'] = 'FAIL'
                proof['cleanupFailurePhase'] = self.phase
                raise
            finally:
                proof['elapsedSeconds'] = round(time.monotonic() - started, 3)
                path = ROOT / 'artifacts/next-cms-effects-stage-proof.txt'
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(proof, ensure_ascii=False, indent=2) + '\n')
                path.chmod(0o600)
