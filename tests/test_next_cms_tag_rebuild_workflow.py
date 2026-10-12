from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]

class NextCmsGitDeploymentTests(unittest.TestCase):
    def test_portainer_builds_git_source_without_actions_runner(self):
        self.assertFalse((ROOT / '.forgejo/workflows/rebuild-weact-next.yml').exists())
        source = (ROOT / 'compose.candidate.yaml').read_text()
        self.assertIn('context: ./apps/cms', source)
        self.assertIn('dockerfile: Dockerfile', source)
        self.assertNotIn('    image:', source)
        self.assertIn('next-cms-candidate:', source)
        self.assertIn('weact-next.devfor.link', source)
        self.assertNotIn('sablier.', source)
        self.assertIn('WEACT_S3_KEY_PREFIX: weact-new/', source)
        self.assertIn('WEACT_DATA_SCOPE: weact-new', source)

if __name__ == '__main__':
    unittest.main()
