"""No live clone, DB or S3 operations; pinned native models only."""
import unittest
from tests import test_domain
class PrivateReadonly(unittest.TestCase):
    def test_readonly_startup_and_native_handoff(self):
        test_domain.DomainTests.run_php(self,'next-cms-private-readonly.php','Private CMS readonly ')

    def test_precore_fatal_flag_and_uncaught_driver_errors(self):
        import pathlib
        import subprocess
        root=pathlib.Path(__file__).resolve().parents[1]
        base=['docker','run','--rm','--network','none','--entrypoint','php']
        tail=['-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a','tests/php/next-cms-private-readonly.php']
        for mode in ('missing','false','string'):
            with self.subTest(mode=mode):
                result=subprocess.run(base+['-e','WEACT_READONLY_FATAL_MODE='+mode]+tail,capture_output=True,text=True,timeout=30)
                self.assertEqual(result.returncode,0,result.stdout+result.stderr)
                self.assertIn('Private readonly fatal guard passed',result.stdout)
        result=subprocess.run(base+['-e','WEACT_READONLY_UNCAUGHT=1']+tail,capture_output=True,text=True,timeout=30)
        self.assertEqual(result.stdout,'{"code":"SOURCE_UNAVAILABLE"}')
        self.assertNotIn('SECRET',result.stdout+result.stderr)
        self.assertNotIn('PASSWORD',result.stdout+result.stderr)

    def test_actual_pinned_wpdb_magic_handle_and_preexecution_filter(self):
        import pathlib
        import subprocess
        root=pathlib.Path(__file__).resolve().parents[1]
        code=r'''
require '/usr/src/wordpress/wp-includes/class-wpdb.php';
function apply_filters($hook,$sql){if($hook==='query')throw new RuntimeException('pre-execution refusal');return $sql;}
$db=(new ReflectionClass('wpdb'))->newInstanceWithoutConstructor();
$handle=new mysqli;$db->dbh=$handle;$db->ready=true;
if($db->dbh!==$handle)throw new RuntimeException('native magic handle mismatch');
try{$db->query('UPDATE synthetic_table SET value=1');throw new RuntimeException('native query accepted');}
catch(RuntimeException $e){if($e->getMessage()!=='pre-execution refusal')throw $e;}
if($db->dbh!==$handle || $db->num_queries!==0)throw new RuntimeException('driver executed');
echo 'Actual pinned wpdb pre-driver refusal passed';
'''
        result=subprocess.run(['docker','run','--rm','--network','none','--entrypoint','php','-v',str(root)+':/app:ro','-w','/app','wordpress@sha256:fd1015ead5cdb1d982be497f8ad74e2c25dc91dcc83155330016da0550cea75a','-r',code],capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        self.assertIn('Actual pinned wpdb pre-driver refusal passed',result.stdout)
