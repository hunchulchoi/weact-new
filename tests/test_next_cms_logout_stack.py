"""CP80 isolated auth qualification keeps content writers disabled."""
import unittest
from unittest import mock
from tests import test_next_cms_http_stack as stack_tests
from tests.test_next_cms_revision_http_protocol import inspected
from tests.test_next_cms_revisions_stage import assert_owned_http_stack
stack, RUN, ROOT = stack_tests.stack, stack_tests.RUN, stack_tests.ROOT

class LogoutStackPolicy(unittest.TestCase):
    def test_current_image_with_disabled_content_gates(self):
        client,_=stack_tests.HttpStackPolicy().fake_client()
        with mock.patch.object(stack.socket,'socket'):
            receipt=stack.start(client,RUN,ROOT,next_image='weact-next-cms-cp80',write_gate='disabled')
        calls={c.args[0]:c.args for c in client.create.call_args_list}
        self.assertEqual(calls['next'][3],'weact-next-cms-cp80')
        self.assertEqual(calls['next'][2]['WEACT_CMS_WRITE_ENABLED'],'0')
        self.assertEqual(calls['next'][2]['WEACT_CMS_WRITE_SCOPE'],'disabled')
        self.assertEqual(calls['wordpress'][2]['WEACT_NEXT_CMS_WRITE_SCOPE'],'disabled')
        self.assertEqual(receipt['nextGate'],'disabled')
        self.assertEqual(receipt['wordpressGate'],'disabled')
        self.assertFalse(receipt['liveGateChanged'])

    def test_unknown_image_or_gate_fails_before_inspection_or_mutation(self):
        for image,gate in [('next:latest','disabled'),('weact-next-cms-cp80','production')]:
            client=mock.Mock()
            with self.assertRaises(stack.StackError):stack.start(client,RUN,ROOT,next_image=image,write_gate=gate)
            client.inspect.assert_not_called();client.call.assert_not_called();client.create.assert_not_called()

    def test_auth_preflight_requires_disabled_gates_without_weakening_fixture_default(self):
        def disabled(kind,name):
            row=inspected(kind,name)
            if kind=='container':
                env=row['Config']['Env']
                row['Config']['Env']=[p.replace('WEACT_CMS_WRITE_ENABLED=1','WEACT_CMS_WRITE_ENABLED=0').replace('WEACT_CMS_WRITE_SCOPE=fixture','WEACT_CMS_WRITE_SCOPE=disabled').replace('WEACT_NEXT_CMS_WRITE_SCOPE=fixture','WEACT_NEXT_CMS_WRITE_SCOPE=disabled') for p in env]
            return row
        self.assertEqual(assert_owned_http_stack('http://127.0.0.1:18082',RUN,disabled,write_gate='disabled'),RUN)
        with self.assertRaises(AssertionError):assert_owned_http_stack('http://127.0.0.1:18082',RUN,disabled)
        with self.assertRaises(AssertionError):assert_owned_http_stack('http://127.0.0.1:18082',RUN,inspected,write_gate='disabled')
        self.assertEqual(assert_owned_http_stack('http://127.0.0.1:18082',RUN,inspected),RUN)

if __name__=='__main__':unittest.main()
