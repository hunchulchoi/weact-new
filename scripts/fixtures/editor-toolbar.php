<?php
declare(strict_types=1);

/** Temporary native CMS toolbar fixtures. Invoke with wp eval require, never eval-file.
 * Setup output contains passwords: capture in memory only. No policy/role edits.
 * Definitions/self-tests are pure; native actions require two explicit opt-ins.
 */
final class EditorToolbarFixture
{
    private const MARKER='WEACT_EDITOR_TOOLBAR_JSON=';
    private const META='_weact_editor_toolbar_run';
    private const NAMES=['administrator','operator'];
    private static function login(string $tag,string $name): string
    {return $tag.'-'.($name==='administrator'?'admin':$name);}
    public static function uuid($value): bool
    {return is_string($value) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/D',$value)===1;}
    private static function require(bool $ok): void
    {if(!$ok)throw new RuntimeException('Editor toolbar fixture scope or ownership invalid');}
    public static function scope(string $environment,string $allow,string $dedicated,string $scope,string $prefix,$run,string $mode): void
    {self::require($environment==='staging' && $allow==='1' && $dedicated==='1' && $scope==='weact-new'
        && $prefix==='weactnew_' && self::uuid($run) && in_array($mode,['setup','cleanup','verify'],true));}
    public static function user(array $actual,array $expected,string $run): void
    {
        self::require(is_int($expected['id']??null) && $expected['id']>0
            && (int)($actual['ID']??0)===$expected['id'] && ($actual['user_login']??null)===$expected['login']
            && ($actual['roles']??null)===[$expected['role']] && ($actual['run']??null)===$run);
    }
    public static function post(array $actual,array $expected,string $run,string $tag): void
    {
        self::require(is_int($expected['id']??null) && $expected['id']>0 && self::uuid($expected['public_id']??null)
            && (int)($actual['ID']??0)===$expected['id'] && (int)($actual['post_author']??0)===$expected['author']
            && ($actual['post_type']??null)==='weact_story' && ($actual['post_status']??null)==='draft'
            && (int)($actual['post_parent']??-1)===0 && ($actual['post_password']??null)===''
            && ($actual['run']??null)===$run && ($actual['public_id']??null)===$expected['public_id']
            && ($actual['fixture_tag']??null)===$tag && str_starts_with($actual['post_title']??'',$tag.' '));
    }
    public static function manifest(array $m,string $processor): array
    {
        self::require(self::uuid($m['uuid']??null) && is_int($m['version']??null) && $m['version']>0
            && preg_match('/^[a-z0-9-]+$/D',$processor)===1);
        $uuid=$m['uuid'];$version=$m['version'];$original=$m['original']??[];
        $ext=['image/png'=>'png','image/jpeg'=>'jpg','image/webp'=>'webp'][$original['mime']??'']??null;
        self::require($ext!==null && ($original['key']??null)==="cms/originals/$uuid/v$version/source.$ext"
            && self::hash($original['sha256']??null) && self::bytes($original['bytes']??null));
        $names=['card_320','card_640','detail_960','detail_1600'];$keys=array_keys($m['variants']??[]);sort($keys);$sorted=$names;sort($sorted);
        self::require($keys===$sorted);$paths=['originals'=>[$original['key']],'derivatives'=>[]];
        foreach($names as$name){$v=$m['variants'][$name];
            self::require(($v['key']??null)==="cms/derivatives/$uuid/v$version/$processor/$name.webp"
                && ($v['mime']??null)==='image/webp' && self::hash($v['sha256']??null) && self::bytes($v['bytes']??null)
                && is_int($v['width']??null) && $v['width']>0 && $v['width']<=1600
                && is_int($v['height']??null) && $v['height']>0 && $v['height']<=16384);
            $paths['derivatives'][]=$v['key'];
        }
        return $paths;
    }
    private static function hash($value): bool
    {return is_string($value) && preg_match('/^[0-9a-f]{64}$/D',$value)===1;}
    private static function bytes($value): bool
    {return is_int($value) && $value>=12 && $value<=20971520;}
    public static function selfTest(): array
    {
        $n=0;$check=static function(callable $callback,bool $pass)use(&$n):void{
            ++$n;$ok=true;try{$callback();}catch(RuntimeException $e){$ok=false;}
            if($ok!==$pass)throw new RuntimeException('Offline editor toolbar protocol assertion failed');
        };
        $run='b223dd37-5d37-49e1-a4b9-25f54d04a291';$tag='editor-toolbar-'.str_replace('-','',$run);
        $good=['staging','1','1','weact-new','weactnew_',$run,'setup'];$check(static fn()=>self::scope(...$good),true);
        foreach([0=>'production',1=>'0',2=>'0',3=>'other',4=>'wp_',5=>'private-memory-secret',6=>'delete-all']as$k=>$v){$bad=$good;$bad[$k]=$v;$check(static fn()=>self::scope(...$bad),false);}
        $u=['id'=>3,'login'=>$tag.'-operator','role'=>'weact_operator'];$a=['ID'=>'3','user_login'=>$u['login'],'roles'=>['weact_operator'],'run'=>$run];
        $check(static fn()=>self::user($a,$u,$run),true);
        foreach(['ID'=>4,'user_login'=>'real-admin','roles'=>['administrator'],'run'=>'foreign']as$k=>$v){$bad=$a;$bad[$k]=$v;$check(static fn()=>self::user($bad,$u,$run),false);}
        $p=['id'=>7,'author'=>3,'public_id'=>$run];$a=['ID'=>7,'post_author'=>'3','post_type'=>'weact_story','post_status'=>'draft','post_parent'=>0,
            'post_password'=>'','run'=>$run,'public_id'=>$run,'fixture_tag'=>$tag,'post_title'=>$tag.' operator'];
        $check(static fn()=>self::post($a,$p,$run,$tag),true);
        foreach(['post_author'=>4,'post_type'=>'page','post_status'=>'publish','post_parent'=>8,'post_password'=>'secret',
            'run'=>'foreign','public_id'=>'invalid','fixture_tag'=>'foreign','post_title'=>'real title']as$k=>$v){$bad=$a;$bad[$k]=$v;$check(static fn()=>self::post($bad,$p,$run,$tag),false);}
        $m=['uuid'=>$run,'version'=>1,'original'=>['key'=>"cms/originals/$run/v1/source.png",'mime'=>'image/png','bytes'=>100,'sha256'=>str_repeat('a',64)],'variants'=>[]];
        foreach(['card_320','card_640','detail_960','detail_1600']as$name)$m['variants'][$name]=['key'=>"cms/derivatives/$run/v1/webp-v1/$name.webp",'mime'=>'image/webp','bytes'=>100,'width'=>96,'height'=>64,'sha256'=>str_repeat('b',64)];
        $check(static fn()=>self::manifest($m,'webp-v1'),true);
        foreach(['uuid'=>'../foreign','version'=>'1']as$k=>$v){$bad=$m;$bad[$k]=$v;$check(static fn()=>self::manifest($bad,'webp-v1'),false);}
        foreach(['key'=>'cms/originals/foreign/source.png','sha256'=>'private-secret','bytes'=>20971521]as$k=>$v){$bad=$m;$bad['original'][$k]=$v;$check(static fn()=>self::manifest($bad,'webp-v1'),false);}
        foreach(['key'=>"cms/derivatives/$run/v2/webp-v1/card_320.webp",'mime'=>'image/svg+xml','width'=>0,'height'=>16385,'bytes'=>true]as$k=>$v){$bad=$m;$bad['variants']['card_320'][$k]=$v;$check(static fn()=>self::manifest($bad,'webp-v1'),false);}
        $bad=$m;unset($bad['variants']['card_640']);$check(static fn()=>self::manifest($bad,'webp-v1'),false);
        return ['assertions'=>$n,'network'=>0,'writes'=>0];
    }
    private static function json(array $data): void
    {echo self::MARKER.wp_json_encode($data)."\n";}
    public static function run(): void
    {
        global $wpdb;
        $run=getenv('WEACT_TEST_RUN_ID');$mode=getenv('WEACT_TEST_MODE')?:'setup';
        self::scope(wp_get_environment_type(),getenv('WEACT_STAGE_TEST_ALLOW')?:'',getenv('WEACT_EDITOR_TOOLBAR_TEST_ALLOW')?:'',
            getenv('WEACT_DATA_SCOPE')?:'',$wpdb->prefix,$run,$mode);
        self::require(class_exists(\Weact\Cms::class) && class_exists(\Weact\CmsMedia::class));
        $tag='editor-toolbar-'.str_replace('-','',$run);$key='weact_fixture_'.$tag;
        $query=static function(string $sql,bool $many=false)use($wpdb){
            $result=$many?$wpdb->get_results($sql,ARRAY_A):$wpdb->get_row($sql,ARRAY_A);
            self::require($wpdb->last_error==='');return $result;
        };
        $save=static function(array $state)use($key):void{update_option($key,$state,false);self::require(get_option($key)!==false && get_option($key)===$state);};
        $sync=static fn()=>$query($wpdb->prepare("SELECT * FROM {$wpdb->options} WHERE option_name=%s",'weact_cms_sync_error'));
        $projection=static fn(string $uuid)=>$query($wpdb->prepare("SELECT * FROM {$wpdb->prefix}weact_contents WHERE public_id=%s",$uuid));
        $state=get_option($key,false);
        if($mode==='setup'){
            self::require($state===false);
            foreach(['administrator','weact_operator']as$role){$r=get_role($role);self::require($r && $r->has_cap('edit_weact_contents') && $r->has_cap('upload_files'));}
            $baseline=$sync();self::require(!$baseline || in_array(maybe_unserialize($baseline['option_value']),[false,'',0,'0',null],true));
            $state=['run_id'=>$run,'fixture_tag'=>$tag,'users'=>[],'posts'=>[],'media'=>[],'sync'=>$baseline];$save($state);$credentials=[];
            foreach(self::NAMES as$name){
                $login=self::login($tag,$name);$role=$name==='operator'?'weact_operator':'administrator';
                self::require(!username_exists($login));$password=wp_generate_password(32,true,true);
                $uid=wp_insert_user(['user_login'=>$login,'user_pass'=>$password,'user_email'=>$login.'@example.invalid','display_name'=>$tag.' '.$name,'role'=>$role]);
                self::require(!is_wp_error($uid) && $uid>0);
                $state['users'][$name]=['id'=>(int)$uid,'login'=>$login,'role'=>$role];$save($state);
                update_user_meta($uid,self::META,$run);self::require(get_user_meta($uid,self::META,true)===$run);
                wp_set_current_user($uid);self::require(\Weact\Cms::canManage() && current_user_can('upload_files'));
                $uuid=wp_generate_uuid4();self::require(self::uuid($uuid) && !$projection($uuid));
                $state['posts'][$name]=['id'=>0,'author'=>(int)$uid,'public_id'=>$uuid,'attachment_id'=>0];$save($state);
                $id=wp_insert_post(wp_slash(['post_type'=>'weact_story','post_status'=>'draft','post_author'=>$uid,
                    'post_title'=>$tag.' '.$name,'post_content'=>'<!-- wp:paragraph --><p>임시 도구막대 검증</p><!-- /wp:paragraph -->',
                    'meta_input'=>[self::META=>$run,'_weact_fixture_tag'=>$tag,'_weact_public_id'=>$uuid,'_weact_board_tab'=>'rescue','_weact_content_kind'=>'story']]),true);
                self::require(!is_wp_error($id) && $id>0);$state['posts'][$name]['id']=(int)$id;$save($state);
                // Tiny inline-generated PNG, not a public remote image or copied photo.
                require_once ABSPATH.'wp-admin/includes/image.php';
                $image=imagecreatetruecolor(96,64);self::require($image!==false);imagefill($image,0,0,imagecolorallocate($image,8,104,114));
                ob_start();imagepng($image);$png=ob_get_clean();imagedestroy($image);
                $upload=wp_upload_bits($tag.'-'.$name.'.png',null,$png);self::require(empty($upload['error']));
                $attachment=wp_insert_attachment(['post_title'=>$tag.' '.$name.' image','post_mime_type'=>'image/png','post_status'=>'inherit',
                    'post_author'=>$uid,'meta_input'=>[self::META=>$run,'_weact_fixture_tag'=>$tag]],$upload['file'],$id,true);
                self::require(!is_wp_error($attachment) && $attachment>0);
                $state['posts'][$name]['attachment_id']=(int)$attachment;$save($state);
                $manifest=get_post_meta($attachment,\Weact\CmsMedia::META,true);
                self::manifest($manifest,\Weact\ImageProcessor::VERSION);
                $state['media'][(int)$attachment]=$manifest;$save($state);
                wp_update_attachment_metadata($attachment,wp_generate_attachment_metadata($attachment,$upload['file']));
                self::manifest(get_post_meta($attachment,\Weact\CmsMedia::META,true),\Weact\ImageProcessor::VERSION);
                $credentials[$name]=['id'=>(int)$uid,'username'=>$login,'password'=>$password];
            }
            self::json(['run_id'=>$run,'fixture_tag'=>$tag,'users'=>$credentials,'posts'=>$state['posts']]);return;
        }
        if($state===false && $mode==='cleanup'){
            // No state means no authority to delete. Prove absence of token users/posts/options.
            self::require(!$query($wpdb->prepare("SELECT ID FROM {$wpdb->users} WHERE BINARY user_login IN (%s,%s) LIMIT 1",self::login($tag,'administrator'),self::login($tag,'operator'))));
            self::require(!$query($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value=%s LIMIT 1",self::META,$run)));
            self::json(['run_id'=>$run,'fixture_tag'=>$tag,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0]]);return;
        }
        self::require(is_array($state) && ($state['run_id']??null)===$run && ($state['fixture_tag']??null)===$tag);
        $owned=[];$media=[];$rows=[];$uids=[];
        foreach($state['users']as$name=>$record){
            self::require(in_array($name,self::NAMES,true) && $record['login']===self::login($tag,$name) && $record['role']===($name==='operator'?'weact_operator':'administrator'));
            $user=get_user_by('id',$record['id']);self::require((bool)$user);
            $actual=['ID'=>$user->ID,'user_login'=>$user->user_login,'roles'=>$user->roles,'run'=>get_user_meta($user->ID,self::META,true)];
            self::user($actual,$record,$run);$uids[]=$user->ID;
        }
        foreach($state['posts']as$name=>$record){
            // Recover a crash between post insertion and recording the returned ID,
            // exclusively through a reserved UUID + token metadata + scoped author.
            if(!$record['id']){
                $found=$query($wpdb->prepare("SELECT p.ID FROM {$wpdb->posts} p JOIN {$wpdb->postmeta} m ON m.post_id=p.ID AND m.meta_key='_weact_public_id' AND BINARY m.meta_value=%s WHERE p.post_author=%d LIMIT 2",$record['public_id'],$record['author']),true);
                self::require(count($found)<=1);if(!$found)continue;$record['id']=(int)$found[0]['ID'];
            }
            $post=get_post($record['id']);self::require((bool)$post);
            $actual=(array)$post;$actual['run']=get_post_meta($post->ID,self::META,true);$actual['public_id']=get_post_meta($post->ID,'_weact_public_id',true);
            $actual['fixture_tag']=get_post_meta($post->ID,'_weact_fixture_tag',true);self::post($actual,$record,$run,$tag);
            $owned[$post->ID]=$record;$row=$projection($record['public_id']);
            if($row){
                self::require($row['author_ref']==='wp:'.$record['author'] && $row['slug']==='cms-'.$record['public_id']);
                foreach(['animal_content','content_media','external_links','source_records']as$table){
                    self::require(!$query($wpdb->prepare("SELECT content_id FROM {$wpdb->prefix}weact_$table WHERE content_id=%d LIMIT 1",$row['id'])));
                }
            }
            $rows[$post->ID]=$row;
        }
        if($uids){
            $native=$query("SELECT ID,post_type,post_parent,post_author,post_title FROM {$wpdb->posts} WHERE post_author IN (".implode(',',array_map('intval',$uids)).")",true);
            self::require(count($native)<100);
            foreach($native as$post){$id=(int)$post['ID'];
                if(isset($owned[$id]))continue;
                if($post['post_type']==='revision'){
                    self::require(isset($owned[(int)$post['post_parent']]) && (int)$post['post_author']===$owned[(int)$post['post_parent']]['author']);continue;
                }
                self::require($post['post_type']==='attachment' && isset($owned[(int)$post['post_parent']])
                    && (int)$post['post_author']===$owned[(int)$post['post_parent']]['author']);
                $actor=null;foreach($state['users']as$name=>$user)if($user['id']===(int)$post['post_author'])$actor=$name;
                self::require($actor!==null && $post['post_title']===$tag.' '.$actor.' image'
                    && get_post_meta($id,self::META,true)===$run && get_post_meta($id,'_weact_fixture_tag',true)===$tag);
                $m=get_post_meta($id,\Weact\CmsMedia::META,true);
                self::require(is_array($m) && isset($state['media'][$id]) && $state['media'][$id]===$m
                    && $state['posts'][$actor]['attachment_id']===$id);
                $paths=self::manifest($m,\Weact\ImageProcessor::VERSION);
                self::require(get_post_meta($id,'_wp_attached_file',true)==='weact-cms-private/'.$m['uuid'].'/v'.$m['version'].'/detail_1600.webp');
                $sameManifest=$query($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key=%s AND BINARY meta_value=%s",\Weact\CmsMedia::META,maybe_serialize($m)),true);
                self::require(count($sameManifest)===1 && (int)$sameManifest[0]['post_id']===$id);
                $media[$id]=['manifest'=>$m,'paths'=>$paths];
            }
        }
        // Reject duplicate native/domain UUIDs before performing ANY cleanup write.
        foreach($owned as$id=>$record){
            $identities=$query($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key='_weact_public_id' AND BINARY meta_value=%s",$record['public_id']),true);
            self::require(count($identities)===1 && (int)$identities[0]['post_id']===$id);
            $duplicates=$query($wpdb->prepare("SELECT id FROM {$wpdb->prefix}weact_contents WHERE public_id=%s LIMIT 2",$record['public_id']),true);
            self::require(count($duplicates)<=1);
        }
        if($mode==='verify'){
            self::require(count($owned)===2 && count($media)===2);
            foreach($owned as$id=>$record){$body=get_post($id)->post_content;
                self::require(!str_contains($body,'_wpnonce=') && !str_contains($body,'preview_nonce='));
                foreach(['paragraph','heading','image','gallery','table']as$name)self::require(str_contains($body,'wp:'.$name));
            }
            self::json(['run_id'=>$run,'fixture_tag'=>$tag,'verified'=>['posts'=>2,'media'=>2]]);return;
        }
        $beforeCleanupSync=$sync();
        self::require(!$beforeCleanupSync || in_array(maybe_unserialize($beforeCleanupSync['option_value']),[false,'',0,'0',null],true));
        wp_set_current_user(0); // CLI cleanup does not borrow a real person's account.
        if($media){$store=new \Weact\Storage();foreach($media as$id=>$record){
            self::require(get_post_meta($id,\Weact\CmsMedia::META,true)===$record['manifest']);
            foreach($record['paths']as$bucket=>$paths)foreach($paths as$path)$store->delete($bucket,$path);
            foreach(['originals','derivatives']as$bucket){
                $listing=$store->inventory($bucket,'cms/'.$bucket.'/'.$record['manifest']['uuid'].'/',10);
                self::require($listing['items']===[] && $listing['truncated']===false);
            }
            self::require((bool)wp_delete_attachment($id,true) && !get_post($id));
        }}
        foreach($owned as$id=>$record){
            self::require((bool)wp_delete_post($id,true) && !get_post($id));$row=$rows[$id];
            if($row)self::require($wpdb->delete($wpdb->prefix.'weact_contents',['id'=>$row['id'],'public_id'=>$record['public_id'],
                'author_ref'=>'wp:'.$record['author'],'slug'=>'cms-'.$record['public_id']])===1);
            self::require(!$projection($record['public_id']));
        }
        require_once ABSPATH.'wp-admin/includes/user.php';
        foreach($uids as$id){self::require((bool)wp_delete_user($id) && !get_user_by('id',$id));}
        // Cms::saved may remove a healthy sync flag. Restore only the exact healthy
        // baseline, with SQL CAS and cache invalidation (false persists as '').
        $current=$sync();if($current!==$state['sync']){
            self::require(!$current || in_array(maybe_unserialize($current['option_value']),[false,'',0,'0',null],true));
            if($current)self::require($wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_id=%d AND option_name=%s AND BINARY option_value=%s AND BINARY autoload=%s",
                $current['option_id'],'weact_cms_sync_error',$current['option_value'],$current['autoload']))===1);
            if($state['sync'])self::require($wpdb->insert($wpdb->options,$state['sync'])===1);
            foreach(['alloptions','notoptions','weact_cms_sync_error']as$cache)wp_cache_delete($cache,'options');
        }
        self::require($sync()===$state['sync']);
        self::require(!$query("SELECT ID FROM {$wpdb->posts} WHERE post_author IN (".implode(',',array_map('intval',$uids?:[0])).") LIMIT 1"));
        delete_option($key);self::require(get_option($key,false)===false);
        self::json(['run_id'=>$run,'fixture_tag'=>$tag,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0]]);
    }
}
if(!defined('WEACT_EDITOR_TOOLBAR_OFFLINE')){
    try{EditorToolbarFixture::run();}
    catch(Throwable $error){throw new RuntimeException('Editor toolbar fixture operation refused; preserve owned state');}
}
