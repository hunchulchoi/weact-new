import unittest
from unittest import mock
from tests import test_next_cms_http_stack as base
class AnimalHistoryStack(unittest.TestCase):
 def test_current_domain_image_with_disabled_content_writers(self):
  client,_=base.HttpStackPolicy().fake_client()
  with mock.patch.object(base.stack.socket,'socket'):
   receipt=base.stack.start(client,base.RUN,base.ROOT,next_image='weact-next-cms-cp82',write_gate='disabled')
  calls={call.args[0]:call.args for call in client.create.call_args_list}
  self.assertEqual(calls['next'][3],'weact-next-cms-cp82');self.assertEqual(calls['next'][2]['WEACT_CMS_WRITE_ENABLED'],'0');self.assertEqual(receipt['wordpressGate'],'disabled');self.assertFalse(receipt['liveGateChanged'])
