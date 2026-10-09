import pathlib, subprocess, unittest
class NextCmsBridgeTests(unittest.TestCase):
    def test_offline_auth_policy_and_read_adapter(self):
        root=pathlib.Path(__file__).resolve().parents[1]
        result=subprocess.run(['php',str(root/'tests/php/next-cms-bridge.php')],capture_output=True,text=True)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertRegex(result.stdout,r'Next CMS bridge \d+ assertions passed')
if __name__=='__main__':unittest.main()
