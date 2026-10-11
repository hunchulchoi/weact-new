"""The CMS account bridge boots while persistent account writes stay gated."""
import pathlib
import re
import subprocess
import unittest
from tests.test_next_cms_client_account_access_bootstrap import PHP_BOOT, IMAGE

ROOT = pathlib.Path(__file__).resolve().parents[1]
ORDER = ['ClientManagementBridge', 'ClientAccountChangeInput', 'ClientAccountReauthentication',
         'ClientAccountNativeCreate', 'ClientAccountCreation', 'ClientAccountMutation', 'ClientAccountMutationBridge']


class AccountLoaderTests(unittest.TestCase):
    def test_account_helpers_load_once_in_dependency_order(self):
        source = (ROOT / 'wp-content/plugins/weact-core/weact-core.php').read_text()
        names = re.findall(r"'([A-Za-z]+)'", source.split('as $class)', 1)[0])
        positions = [names.index(name) for name in ORDER]
        self.assertEqual(positions, sorted(positions))
        for name in ORDER:
            self.assertEqual(names.count(name), 1)
        self.assertEqual(source.count('\\Weact\\ClientAccountMutationBridge::register();'), 1)
        self.assertNotIn('wp_insert_user(', source)
        self.assertNotIn('ClientAccountMutation::apply(', source)

    def test_actual_plugin_boot_rejects_account_writes_with_closed_gate(self):
        script = PHP_BOOT.replace("'WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'0'", "'WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1'")
        script = script.replace("check(!class_exists('Weact\\\\'.$class,false));", "check(class_exists('Weact\\\\'.$class,false));")
        script = script.replace('echo "Account access actual plugin boot passed\\n";', r'''
        foreach(['ClientAccountNativeCreate','ClientAccountCreation']as$class)check(class_exists('Weact\\'.$class,false));
        $beforeReads=$reads;
        $input=['operation'=>'delete','version'=>'sha256:'.str_repeat('a',64),'targetId'=>2,'mutationId'=>'22345678-1234-4234-8234-123456789abc','reauthPassword'=>'SYNTHETIC_PASSWORD'];
        $value=\Weact\ClientAccountMutation::apply($input);check($value instanceof WP_Error&&$value->get_error_code()==='WRITE_DISABLED'&&$value->get_error_data()['status']===503);
        $input=['operation'=>'create','version'=>$input['version'],'login'=>'fixture_client','displayName'=>'담당자','password'=>'SYNTHETIC_NEW_PASSWORD','reauthPassword'=>$input['reauthPassword'],'mutationId'=>$input['mutationId']];
        $value=\Weact\ClientAccountMutation::apply($input);check($value instanceof WP_Error&&$value->get_error_code()==='WRITE_DISABLED'&&$value->get_error_data()['status']===503);check($reads===$beforeReads);
        $registered=[];function register_rest_route($namespace,$path,$options){$GLOBALS['registered'][]=[$namespace,$path,$options];}
        $closures=[];foreach($wp_filter['rest_api_init']->callbacks as$callbacks)foreach($callbacks as$row)if($row['function'] instanceof Closure){$r=new ReflectionFunction($row['function']);if($r->getClosureScopeClass()?->getName()==='Weact\\ClientAccountMutationBridge')$closures[]=$row['function'];}
        check(count($closures)===1);$closures[0]();check(count($registered)===1);[$namespace,$path,$options]=$registered[0];
        check($namespace==='weact/v1'&&$path==='/next-cms/client-management/accounts');
        check($options['methods']===['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS']);
        check($options['permission_callback']===['Weact\\ClientAccountMutationBridge','permission']);
        check($options['callback']===['Weact\\ClientAccountMutationBridge','save']);
        echo "Account writer actual plugin boot passed\n";
        ''')
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE, '-r', script],
                                capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout, 'Account writer actual plugin boot passed\n')
