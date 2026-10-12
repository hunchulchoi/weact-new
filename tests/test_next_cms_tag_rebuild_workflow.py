from pathlib import Path
import unittest

WORKFLOW = Path(__file__).resolve().parents[1] / '.forgejo/workflows/rebuild-weact-next.yml'

class NextCmsTagRebuildWorkflowTests(unittest.TestCase):
    def test_only_release_tags_build_and_deploy_from_main_history(self):
        source = WORKFLOW.read_text()
        self.assertIn("tags: ['weact-next-*']", source)
        self.assertIn('git merge-base --is-ancestor "$GITHUB_SHA" FETCH_HEAD', source)
        self.assertIn('docker/build?dockerfile=Dockerfile&pull=1&t=$image', source)

    def test_deploy_is_bound_to_the_named_candidate_and_keeps_runtime_env(self):
        source = WORKFLOW.read_text()
        self.assertIn('api/stacks/45', source)
        self.assertIn("metadata.get('Name') != 'weact-next'", source)
        self.assertIn("'Env': metadata.get('Env', [])", source)
        self.assertIn("'PullImage': False", source)
        self.assertIn('health', source.lower())
        self.assertIn('--config "$RUNNER_TEMP/portainer.curlrc"', source)

if __name__ == '__main__':
    unittest.main()
