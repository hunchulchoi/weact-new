"""Load the CMS presentation settings without provisioning storage or writes."""
import pathlib
import re
import subprocess
import unittest
from tests.test_next_cms_client_account_access_bootstrap import PHP_BOOT, IMAGE

ROOT = pathlib.Path(__file__).resolve().parents[1]


class BoardLayoutLoaderTests(unittest.TestCase):
    def test_client_redirect_allows_only_enabled_board_session_get(self):
        script = r'''
        declare(strict_types=1);
        class WP_User {public array $roles=['weact_client'];}
        function wp_get_current_user(){return new WP_User;}
        function wp_doing_ajax(){return false;}
        function admin_url($path){return '/wp-admin/'.$path;}
        function wp_safe_redirect($url){throw new RuntimeException('redirect');}
        require '/app/wp-content/plugins/weact-core/src/BoardLayoutBridge.php';
        require '/app/wp-content/plugins/weact-core/src/AdminChrome.php';
        $pagenow='admin-post.php';$_GET=['action'=>'weact_board_layout_session'];$_SERVER['REQUEST_METHOD']='GET';putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED=1');
        \Weact\AdminChrome::bounceHome();
        foreach(['disabled','post','wrong']as$case){
            putenv('WEACT_NEXT_CMS_BRIDGE_ENABLED='.($case==='disabled'?'0':'1'));
            $_SERVER['REQUEST_METHOD']=$case==='post'?'POST':'GET';$_GET['action']=$case==='wrong'?'unrelated':'weact_board_layout_session';
            try{\Weact\AdminChrome::bounceHome();throw new RuntimeException('missing redirect');}catch(RuntimeException $e){if($e->getMessage()!=='redirect')throw$e;}
        }
        echo "Board CMS client session redirect passed\n";
        '''
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE, '-r', script],
                                capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout, 'Board CMS client session redirect passed\n')

    def test_actual_loader_includes_presentation_bridge_and_authority_once(self):
        source = (ROOT / 'wp-content/plugins/weact-core/weact-core.php').read_text()
        names = re.findall(r"'([A-Za-z]+)'", source.split('as $class)', 1)[0])
        for name in ['ClientManagementResourceAccess', 'BoardLayoutBridge']:
            self.assertEqual(names.count(name), 1)
        self.assertLess(names.index('ClientManagementResourceAccess'), names.index('PopupBridge'))
        self.assertLess(names.index('CmsBoard'), names.index('BoardLayoutBridge'))
        self.assertEqual(source.count('\\Weact\\BoardLayoutBridge::register();'), 1)
        self.assertNotIn('BoardLayoutBridge::save(', source)
        self.assertNotIn('weact_board_layouts', source)

    def test_actual_plugin_registers_only_fixed_paths_without_writing(self):
        script = PHP_BOOT.replace("'WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'0'", "'WEACT_NEXT_CMS_BRIDGE_ENABLED'=>'1'")
        script = script.replace('echo "Account access actual plugin boot passed\\n";', r'''
        foreach(['admin_post_','admin_post_nopriv_']as$prefix){
            $rows=$wp_filter[$prefix.'weact_board_layout_session']->callbacks[10]??[];
            $matching=array_filter($rows,fn($row)=>$row['function']===['Weact\\BoardLayoutBridge','bootstrap']);check(count($matching)===1);
        }
        $registered=[];function register_rest_route($namespace,$path,$options){$GLOBALS['registered'][]=[$namespace,$path,$options];}
        $closures=[];foreach($wp_filter['rest_api_init']->callbacks as$callbacks)foreach($callbacks as$row)if($row['function'] instanceof Closure){$r=new ReflectionFunction($row['function']);if($r->getClosureScopeClass()?->getName()==='Weact\\BoardLayoutBridge')$closures[]=$row['function'];}
        check(count($closures)===1);$before=$reads;$closures[0]();check($reads===$before);check(count($registered)===2);
        foreach($registered as$index=>[$namespace,$path,$options]){
            check($namespace==='weact/v1');check($path==='/next-cms/board-layouts'.($index===0?'':'/save'));
            check($options['methods']==='GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS');check($options['permission_callback'] instanceof Closure);check($options['callback'] instanceof Closure);
        }
        check(!function_exists('update_option'));check(!function_exists('add_option'));
        echo "Board layouts actual plugin boot passed\n";
        ''')
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'php',
                                 '-v', f'{ROOT}:/app:ro', '-w', '/app', IMAGE, '-r', script],
                                capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(result.stdout, 'Board layouts actual plugin boot passed\n')
