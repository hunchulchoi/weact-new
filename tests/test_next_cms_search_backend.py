"""Resolve the deployment overlay without starting any service."""
import unittest
from tests import test_next_cms_deployment_contract as deployment

class NextCmsSearchBackendTests(unittest.TestCase):
    def test_default_backend_and_trusted_portainer_override(self):
        fixture = deployment.NextCmsDeploymentContractTests()
        for supplied, expected in [({}, 'wordpress'), ({'WEACT_CMS_SEARCH_BACKEND':'native'}, 'native')]:
            config = fixture.config(supplied)
            env = config['services']['next-cms']['environment']
            self.assertEqual(env.get('WEACT_CMS_SEARCH_BACKEND'), expected)
            self.assertEqual(env['WEACT_CMS_WRITE_ENABLED'], '0')
            self.assertEqual(env['WEACT_CMS_WRITE_SCOPE'], 'disabled')
