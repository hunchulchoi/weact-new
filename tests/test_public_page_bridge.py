"""Pure public-page WordPress bridge contracts: pinned PHP, no network or DB."""
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
IMAGE = "wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309"


class PublicPageBridgeTests(unittest.TestCase):
    def test_bounded_anonymous_native_page_receipts(self):
        result = subprocess.run(
            ["docker", "run", "--rm", "--network", "none", "--entrypoint", "php",
             "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE,
             "tests/php/public-page-bridge.php"],
            capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, "Public page native receipt contract failed")
        self.assertRegex(result.stdout, r"Public page bridge \d+ assertions passed")

    def test_actual_wordpress_page_defaults_without_unbounded_owner_reload(self):
        program = r'''<?php
        declare(strict_types=1);
        define('ABSPATH','/usr/src/wordpress/');define('WPINC','wp-includes');define('OBJECT','OBJECT');define('ARRAY_A','ARRAY_A');define('ARRAY_N','ARRAY_N');
        require_once ABSPATH.WPINC.'/load.php';require_once ABSPATH.WPINC.'/plugin.php';require_once ABSPATH.WPINC.'/functions.php';require_once ABSPATH.WPINC.'/meta.php';require_once ABSPATH.WPINC.'/class-wp-post.php';require_once ABSPATH.WPINC.'/post.php';require_once ABSPATH.WPINC.'/formatting.php';
        require '/app/wp-content/plugins/weact-core/src/CmsBridge.php';require '/app/wp-content/plugins/weact-core/src/PublicPageBridge.php';
        $checks=0;function check($ok,$label){$GLOBALS['checks']++;if(!$ok)throw new RuntimeException($label);}
        $GLOBALS['cache']=[];function wp_cache_get($id,$group){return $GLOBALS['cache'][$group][$id]??false;}
        function wp_cache_set($id,$value,$group){$GLOBALS['cache'][$group][$id]=$value;return true;}
        function wp_cache_add($id,$value,$group){return wp_cache_set($id,$value,$group);}
        $wpdb=new class{public $posts='native_posts',$raw=0;function prepare($sql,...$args){return$sql;}function get_row($sql){$this->raw++;throw new RuntimeException('Unbounded owner reload');}};
        $GLOBALS['wp_meta_keys']=['post'=>['weact_page'=>['_weact_content_kind'=>['default'=>'page-default'],'precedence'=>['default'=>'page']], 'weact_story'=>['_weact_content_kind'=>['default'=>'story-default']],''=>['precedence'=>['default'=>'global']]]];
        add_filter('default_post_metadata','filter_default_metadata',10,5);
        $row=(object)['ID'=>12,'post_type'=>'weact_page','post_name'=>'about','post_title'=>'안내','post_content'=>'<p>본문</p>','post_excerpt'=>'요약','post_status'=>'publish','post_password'=>'','post_author'=>'7','post_date'=>'2026-01-01 09:00:00','post_date_gmt'=>'2026-01-01 00:00:00','post_modified_gmt'=>'2026-01-02 00:00:00'];$post=new WP_Post($row);
        $rows=[['meta_id'=>'1','meta_key'=>'_weact_next_cms_version','meta_value'=>'version'],['meta_id'=>'2','meta_key'=>'repeated','meta_value'=>'first'],['meta_id'=>'3','meta_key'=>'repeated','meta_value'=>'second'],['meta_id'=>'4','meta_key'=>'serialized','meta_value'=>serialize(['safe'=>'value'])]];
        $map=[];foreach($rows as$item)$map[$item['meta_key']][]=$item['meta_value'];$GLOBALS['cache']['post_meta'][12]=$map;$GLOBALS['cache']['posts'][12]=$post;
        $expected=Weact\CmsBridge::version($post);check($wpdb->raw===0,'native expected version uses fixture owner cache');
        unset($GLOBALS['cache']['posts'][12]);
        try{get_post_meta(12,'_weact_content_kind',true);throw new RuntimeException('Missing expected unbounded read');}catch(RuntimeException $error){check($error->getMessage()==='Unbounded owner reload'&&$wpdb->raw===1,'actual WP defaults otherwise issue SELECT star');}
        $wpdb->raw=0;$filter=(new ReflectionMethod(Weact\PublicPageBridge::class,'metadataFilter'))->invoke(null,12,$rows);add_filter('get_post_metadata',$filter,PHP_INT_MAX,4);
        try{
            check(Weact\CmsBridge::version($post)===$expected,'actual WP page canonical version equals bounded resolver');
            check(get_post_meta(12,'_weact_content_kind',true)==='page-default','actual page subtype defaults exclude story subtype');
            check(get_post_meta(12,'precedence',true)==='global','global defaults retain native precedence');
            check(get_post_meta(12,'unregistered',false)===[]&&get_post_meta(12,'unregistered',true)==='','unregistered absence bypasses owner SELECT star');
            check(get_post_meta(12,'repeated',false)===['first','second']&&get_post_meta(12,'repeated',true)==='first','native repeated custom key semantics retained');
            check(get_post_meta(12,'serialized',true)===['safe'=>'value'],'native unserialization retained');
            check(get_post_meta(12,'',true)===$map&&get_post_meta(12,'',false)===$map,'complete raw metadata snapshot semantics');
            check($filter('foreign',13,'unregistered',true)==='foreign','resolver does not grant another owner');
            check($wpdb->raw===0,'bounded page metadata never reloads SELECT star');
        }finally{remove_filter('get_post_metadata',$filter,PHP_INT_MAX);}
        try{get_post_meta(12,'_weact_content_kind',true);throw new RuntimeException('Missing restored unbounded read');}catch(RuntimeException $error){check($error->getMessage()==='Unbounded owner reload'&&$wpdb->raw===1,'resolver cleanup restores native defaults');}
        echo "Actual WordPress bounded page metadata $checks assertions passed\n";
        '''
        result = subprocess.run(
            ["docker", "run", "--rm", "-i", "--network", "none", "--entrypoint", "php",
             "-v", str(ROOT) + ":/app:ro", "-w", "/app", IMAGE],
            input=program, capture_output=True, text=True, timeout=90)
        self.assertEqual(result.returncode, 0, "Actual WordPress page metadata defaults contract failed")
        self.assertRegex(result.stdout, r"Actual WordPress bounded page metadata \d+ assertions passed")
