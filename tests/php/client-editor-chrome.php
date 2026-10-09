<?php
declare(strict_types=1);
namespace Weact {
    final class Cms { public const TYPES=['weact_page','weact_story']; }
    final class AdminChrome { public static bool $client=true;public static function isClient():bool{return self::$client;} }
}
namespace {
    final class WP_Post {public function __construct(public string $post_type){} }
    final class WP_User {public function __construct(public array $roles){} }
    final class ChromeScreen {
        public function __construct(public string $post_type='weact_story',public bool $block=true){}
        public function is_block_editor():bool{return $this->block;}
    }
    $screen=new ChromeScreen();$post=new WP_Post('weact_story');$user=new WP_User(['weact_client']);$hooks=[];$removed=[];$enqueued=[];$inline=[];$assertions=0;
    function add_action($hook,$callback,$priority=10,$accepted=1){global $hooks;$hooks[]=[$hook,$callback,$priority,$accepted];}
    function add_filter($hook,$callback,$priority=10,$accepted=1){add_action($hook,$callback,$priority,$accepted);}
    function remove_action($hook,$callback,$priority=10){global $removed;$removed[]=[$hook,$callback,$priority];}
    function get_current_screen(){global $screen;return $screen;}
    function get_post($id=null){global $post;return $post;}
    function wp_get_current_user(){global $user;return $user;}
    function wp_enqueue_style($handle,$src,$deps=[],$version=false){global $enqueued;$enqueued[]=['style',$handle,$src,$deps,$version];}
    function wp_enqueue_script($handle,$src,$deps=[],$version=false,$footer=false){global $enqueued;$enqueued[]=['script',$handle,$src,$deps,$version,$footer];}
    function wp_add_inline_script($handle,$code,$position='after'){global $inline;$inline[]=[$handle,$code,$position];}
    function plugins_url($path,$plugin){return 'https://offline.invalid/assets/'.$path;}
    function wp_json_encode($value,$flags=0){return json_encode($value,$flags);}
    function check($condition,$message){global $assertions;++$assertions;if(!$condition)throw new RuntimeException($message);}
    require __DIR__.'/../../wp-content/plugins/weact-core/src/ClientEditorChrome.php';
    use Weact\ClientEditorChrome as Chrome;
    Chrome::register();
    foreach(['block_editor_settings_all','enqueue_block_editor_assets','admin_body_class','should_load_remote_block_patterns']as$hook)
        check(in_array($hook,array_column($hooks,0),true),'Missing client chrome hook '.$hook);
    check(!in_array('user_locale',array_column($hooks,0),true),'Chrome must not change language settings');
    $basic=['core/paragraph','core/heading','core/image','core/gallery','core/table','core/list'];
    $original=['allowedBlockTypes'=>$basic,'richEditingEnabled'=>true,'templateLock'=>false,'sentinel'=>'preserved',
        'codeEditingEnabled'=>true,'canLockBlocks'=>true,'canEditCSS'=>true,'enableCustomFields'=>true,
        'supportsTemplateMode'=>true,'availableTemplates'=>['default'=>'Default'],
        '__experimentalBlockPatterns'=>[['name'=>'pattern']], '__experimentalAdditionalBlockPatterns'=>[['name'=>'extra']],
        '__experimentalBlockPatternCategories'=>[['name'=>'category']], '__experimentalAdditionalBlockPatternCategories'=>[['name'=>'extra-category']]];
    $context=(object)['name'=>'core/edit-post','post'=>$post];$settings=Chrome::settings($original,$context);
    foreach(['codeEditingEnabled','canLockBlocks','canEditCSS','enableCustomFields','supportsTemplateMode','enableOpenverseMediaCategory','__experimentalBlockDirectory']as$key)
        check(($settings[$key]??null)===false,'Advanced feature remained enabled '.$key);
    foreach(['availableTemplates','__experimentalBlockPatterns','__experimentalAdditionalBlockPatterns','__experimentalBlockPatternCategories','__experimentalAdditionalBlockPatternCategories']as$key)
        check(($settings[$key]??null)===[],'Native templates/patterns remained available '.$key);
    foreach(['allowedBlockTypes','richEditingEnabled','templateLock','sentinel']as$key)
        check($settings[$key]===$original[$key],'Basic editing setting changed '.$key);
    check($original['codeEditingEnabled']===true,'Settings mutated caller');
    foreach([null,(object)[],(object)['post'=>null],(object)['post'=>(object)['post_type'=>'weact_story']]]as$invalid)
        check(Chrome::settings($original,$invalid)===$original,'Invalid native post context changed');
    check(Chrome::remotePatterns(true)===false,'Client CMS loads external patterns');
    check(str_contains(Chrome::bodyClass('existing'),'weact-client-editor-chrome'),'Client editor scope class missing');
    Chrome::enqueue();check(count($enqueued)===2 && count($inline)===1,'Client editor must enqueue isolated assets once');
    check(in_array('wp-editor',$enqueued[1][3],true) && in_array('wp-data',$enqueued[1][3],true),'Native editor APIs not declared');
    check($inline[0][2]==='before' && str_contains($inline[0][1],'WEACTClientEditorChrome'),'Client context missing before script');
    check(in_array(['enqueue_block_editor_assets','wp_enqueue_editor_block_directory_assets',10],$removed,true),'External block directory assets remain enabled');
    foreach(['post','page','attachment','wp_template']as$type){
        $post=new WP_Post($type);$screen=new ChromeScreen($type);$enqueued=[];$inline=[];$removed=[];
        check(Chrome::settings($original,(object)['name'=>'core/edit-post','post'=>$post])===$original,'Non-CMS settings changed');
        check(Chrome::remotePatterns(true)===true,'Non-CMS remote patterns changed');
        check(Chrome::bodyClass('existing')==='existing','Non-CMS body changed');
        Chrome::enqueue();check($enqueued===[] && $removed===[],'Non-CMS assets/hooks changed');
    }
    $post=new WP_Post('weact_story');$screen=new ChromeScreen();
    check(Chrome::settings($original,(object)['name'=>'core/edit-site','post'=>$post])===$original,'Site editor must remain unchanged');
    \Weact\AdminChrome::$client=false;
    check(Chrome::settings($original,$context)===$original,'Developer editor settings changed');
    $enqueued=[];$removed=[];Chrome::enqueue();check($enqueued===[] && $removed===[],'Developer native editor modified');
    check(Chrome::bodyClass('existing')==='existing','Developer chrome scope added');
    $user=new WP_User(['weact_operator']);
    check(Chrome::settings($original,$context)['codeEditingEnabled']===false,'Native CMS operator must receive presentation trim without Policy');
    $enqueued=[];$removed=[];Chrome::enqueue();check(count($enqueued)===2,'Native CMS operator must receive chrome assets');
    check(str_contains(Chrome::bodyClass('existing'),'weact-client-editor-chrome'),'Native CMS operator scope class missing');
    foreach([['administrator'],['administrator','weact_operator'],['subscriber'],[]]as$roles){
        $user=new WP_User($roles);$enqueued=[];$removed=[];
        check(Chrome::settings($original,$context)===$original,'Non-operator/developer roles must retain original settings');
        Chrome::enqueue();check($enqueued===[] && $removed===[],'Non-operator/developer assets changed');
    }
    $user=new WP_User(['weact_client']);
    // Once Policy exists it is authoritative, even when the older role helper disagrees.
    eval('namespace Weact; final class ClientPolicy {public static bool $client=false;public static function isClient():bool{return self::$client;}}');
    \Weact\AdminChrome::$client=true;check(Chrome::settings($original,$context)===$original,'Policy false must not fall back to role helper');
    $user=new WP_User(['weact_operator']);check(Chrome::settings($original,$context)['codeEditingEnabled']===false,'Explicit operator presentation must work with Policy installed');
    $user=new WP_User(['administrator','weact_operator']);check(Chrome::settings($original,$context)===$original,'Developer mixed role must preserve native editor');
    $user=new WP_User(['weact_client']);
    \Weact\ClientPolicy::$client=true;check(Chrome::settings($original,$context)['codeEditingEnabled']===false,'Policy client scope ignored');
    $screen=new ChromeScreen('weact_story',false);$enqueued=[];$removed=[];Chrome::enqueue();check($enqueued===[],'Classic editor unexpectedly receives block editor chrome');
    echo 'Client editor chrome assertions passed: '.$assertions."\n";
}
