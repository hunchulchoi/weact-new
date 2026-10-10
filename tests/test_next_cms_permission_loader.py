import pathlib,re,unittest
class PermissionLoaderTests(unittest.TestCase):
 def test_loads_native_mutation_helpers_in_dependency_order_and_registers_bridge(self):
  root=pathlib.Path(__file__).resolve().parents[1]
  text=(root/'wp-content/plugins/weact-core/weact-core.php').read_text()
  declarations=text.split('as $class)',1)[0]
  expected=['ClientManagementBridge','ClientPermissionChangeInput','ClientPermissionReauthentication','ClientPermissionMutation','ClientPermissionMutationBridge']
  previous=-1
  for name in expected:
   position=declarations.find("'"+name+"'");self.assertGreater(position,previous,name);previous=position
  self.assertEqual(text.count('\\Weact\\ClientPermissionMutationBridge::register();'),1)
  self.assertNotIn('ClientAccountChangeInput::register()',text)
  self.assertNotIn('ClientPermissionMutation::apply(',text)
