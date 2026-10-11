"""Actual plugin boot: disabled native principal fences stay registered with gates closed."""
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = 'wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309'
PHP_BOOT = r'''
declare(strict_types=1);
define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');
define('WP_PLUGIN_DIR','/app/wp-content/plugins');define('WPMU_PLUGIN_DIR','/app/wp-content/mu-plugins');$wp_plugin_paths=[];
function wp_normalize_path($path){return $path;}
require ABSPATH.WPINC.'/plugin.php';require ABSPATH.WPINC.'/class-wp-error.php';
class WP_User {public function __construct(public int $ID){}}
$reads=0;$rows=['1'];$current=new WP_User(1);$wpdb=(object)['last_error'=>''];
function clean_user_cache($id){}function wp_cache_delete($id,$group){}
function get_userdata($id){++$GLOBALS['reads'];return new WP_User($id);}
function get_user_meta($id,$key,$single){++$GLOBALS['reads'];if($key!=='_weact_client_disabled'||$single!==false)throw new RuntimeException('Unexpected metadata read');return $GLOBALS['rows'];}
function wp_get_current_user(){return $GLOBALS['current'];}
function check($yes){if(!$yes)throw new RuntimeException('Account access bootstrap assertion failed');}
foreach(['WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'0','WEACT_NEXT_CMS_WRITE_SCOPE'=>'disabled','WEACT_WORKER_ENABLED'=>'0','WEACT_DEMO'=>'0']as$key=>$value)putenv($key.'='.$value);
require '/app/wp-content/plugins/weact-core/weact-core.php';
check(class_exists('Weact\\ClientAccountAccess',false));
$methods=['wp_authenticate_user'=>['authenticateUser',1],'authenticate'=>['finalAuthenticate',3],
 'determine_current_user'=>['determineCurrentUser',1],'rest_authentication_errors'=>['restAuthenticationError',1]];
foreach($methods as$hook=>[$method,$argc]){
 $callbacks=$wp_filter[$hook]->callbacks[PHP_INT_MAX]??[];
 $matching=array_filter($callbacks,fn($callback)=>$callback['function']===['Weact\\ClientAccountAccess',$method]);
 check(count($matching)===1);check(array_values($matching)[0]['accepted_args']===$argc);
}
$user=new WP_User(1);foreach(['wp_authenticate_user','authenticate']as$hook){$result=apply_filters($hook,$user,'SYNTHETIC','SYNTHETIC');check($result instanceof WP_Error&&$result->get_error_data()['status']===401);}
check(apply_filters('determine_current_user',1)===0);$current=new WP_User(0);$result=apply_filters('rest_authentication_errors',null);check($result instanceof WP_Error&&$result->get_error_data()['status']===401);
// Access protection remains registered when the scoped CMS account bridge is present.
foreach(['ClientAccountChangeInput','ClientAccountReauthentication','ClientAccountMutation','ClientAccountMutationBridge']as$class)check(class_exists('Weact\\'.$class,false));
foreach(['ClientManagementBridge','ClientPermissionChangeInput','ClientPermissionReauthentication','ClientPermissionMutation','ClientPermissionMutationBridge']as$class)check(class_exists('Weact\\'.$class,false));
// Clear only the synthetic request's private remembered refusal by a valid current principal.
$rows=['0'];check(apply_filters('determine_current_user',1)===1);$reads=0;
foreach([null,false,0]as$anonymous){check(apply_filters('determine_current_user',$anonymous)===$anonymous);check(apply_filters('authenticate',$anonymous,'','')===$anonymous);}
$current=new WP_User(0);check(apply_filters('rest_authentication_errors',null)===null);check($reads===0);
check(isset($wp_filter['activate_weact-core/weact-core.php'],$wp_filter['deactivate_weact-core/weact-core.php']));check(!function_exists('wp_insert_user'));check(!function_exists('update_user_meta'));check(!function_exists('wp_delete_user'));
echo "Account access actual plugin boot passed\n";
'''

class ClientAccountAccessBootstrapTests(unittest.TestCase):
    def test_exact_require_and_unconditional_registration_preserve_permission_loader(self):
        source = (ROOT / 'wp-content/plugins/weact-core/weact-core.php').read_text()
        loader = re.search(r'foreach \(\[(.*?)\] as \$class\)', source)
        self.assertIsNotNone(loader)
        names = re.findall(r"'([A-Za-z]+)'", loader.group(1))
        self.assertEqual(names.count('ClientAccountAccess'), 1)
        self.assertLess(names.index('CmsLogout'), names.index('ClientAccountAccess'))
        self.assertLess(names.index('ClientAccountAccess'), names.index('ClientManagementBridge'))
        registration = '\\Weact\\ClientAccountAccess::register();'
        self.assertEqual(source.count(registration), 1)
        after_loop = source.split(".'/src/'.$class.'.php'; }", 1)[1]
        self.assertTrue(after_loop.lstrip().startswith(registration))
        expected = ['ClientManagementBridge', 'ClientPermissionChangeInput', 'ClientPermissionReauthentication', 'ClientPermissionMutation', 'ClientPermissionMutationBridge']
        positions = [names.index(name) for name in expected]
        self.assertEqual(positions, sorted(positions))
        self.assertEqual(source.count('\\Weact\\ClientPermissionMutationBridge::register();'), 1)
        for included in ['ClientAccountChangeInput', 'ClientAccountReauthentication', 'ClientAccountNativeCreate', 'ClientAccountCreation', 'ClientAccountMutation', 'ClientAccountMutationBridge']:
            self.assertIn(included, names)

    def test_actual_plugin_boot_registers_native_filters_with_all_write_gates_closed(self):
        for bridge, scope in [('0', 'disabled'), ('1', 'disabled'), ('0', 'fixture'), ('1', 'fixture')]:
            with self.subTest(bridge=bridge, scope=scope):
                script = PHP_BOOT.replace("'WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'0'", f"'WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'{bridge}'")
                script = script.replace("'WEACT_NEXT_CMS_WRITE_SCOPE'=>'disabled'", f"'WEACT_NEXT_CMS_WRITE_SCOPE'=>'{scope}'")
                result = subprocess.run([
                    'docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                    '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE, '-r', script,
                ], capture_output=True, text=True, timeout=90)
                self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
                self.assertEqual(result.stdout, 'Account access actual plugin boot passed\n')

if __name__ == '__main__':
    unittest.main()
