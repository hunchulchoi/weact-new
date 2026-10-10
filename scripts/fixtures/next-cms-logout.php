<?php
declare(strict_types=1);
/** CP80: one exact UUID-owned account, three independent native sessions, no content. */
final class NextCmsLogoutFixture
{
    private const MARKER='_weact_next_cms_logout_fixture';
    private const POLICY='_weact_client_permissions';
    private const DISABLED='_weact_client_disabled';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned logout fixture refused');}
    private static function emit(array $data): void {echo 'WEACT_NEXT_CMS_LOGOUT_JSON='.json_encode($data,JSON_THROW_ON_ERROR)."\n";}
    private static function policy(bool $view=true): array {return ['version'=>1,'resources'=>['stories.rescue'=>['view'=>$view]]];}
    private static function fresh(int $id): void {clean_user_cache($id);wp_cache_delete($id,'user_meta');wp_set_current_user(0);}
    private static function persist(string $key,array $state): void {
        update_option($key,$state,false);foreach([$key,'alloptions','notoptions']as$name)wp_cache_delete($name,'options');self::check(get_option($key,null)===$state);
    }
    private static function domains(array $state): array {
        global $wpdb;
        $posts=(int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->posts} WHERE post_author=%d",$state['user']));self::check($wpdb->last_error==='');
        $projections=(int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->prefix}weact_contents WHERE author_ref=%s",'wp:'.$state['user']));self::check($wpdb->last_error==='');
        self::check($posts===0 && $projections===0);
        return ['posts'=>0,'media'=>0,'projections'=>0,'s3Objects'=>0];
    }
    private static function owner(array $state): WP_User {
        global $wpdb;
        self::check(array_keys($state)===['run','tag','user','tokenHashes'] && is_int($state['user']) && $state['user']>0);
        self::fresh($state['user']);$user=get_userdata($state['user']);
        self::check($user instanceof WP_User && $user->user_login===$state['tag'] && $user->user_email===$state['tag'].'@example.invalid'
            && $user->roles===['weact_client'] && get_user_meta($user->ID,self::MARKER,true)===$state['run']
            && user_can($user,'read') && !user_can($user,'edit_weact_contents') && !user_can($user,'upload_files'));
        $marked=$wpdb->get_col($wpdb->prepare("SELECT user_id FROM {$wpdb->usermeta} WHERE BINARY meta_key=%s AND BINARY meta_value=%s",self::MARKER,$state['run']));
        self::check($wpdb->last_error==='' && count($marked)===1 && (int)$marked[0]===$state['user']);
        self::check(count(get_user_meta($user->ID,self::MARKER,false))===1 && count(get_user_meta($user->ID,self::POLICY,false))===1
            && in_array(get_user_meta($user->ID,self::POLICY,true),[self::policy(),self::policy(false)],true)
            && count(get_user_meta($user->ID,self::DISABLED,false))<=1
            && in_array(get_user_meta($user->ID,self::DISABLED,true),['','1'],true)
            && count(get_user_meta($user->ID,'session_tokens',false))<=1);
        self::check(is_array($state['tokenHashes']) && count($state['tokenHashes'])<=3 && count(array_unique($state['tokenHashes']))===count($state['tokenHashes']));
        foreach($state['tokenHashes']as$hash)self::check(is_string($hash) && (bool)preg_match('/^[a-f0-9]{64}$/D',$hash));
        self::domains($state);return$user;
    }
    private static function inspect(array $state): array {
        global $wpdb;self::owner($state);$tokens=get_user_meta($state['user'],'session_tokens',true);self::check($tokens==='' || is_array($tokens));$hashes=array_keys(is_array($tokens)?$tokens:[]);sort($hashes);
        self::check(array_diff($hashes,$state['tokenHashes'])===[]);
        $row=$wpdb->get_row($wpdb->prepare("SELECT * FROM {$wpdb->users} WHERE ID=%d",$state['user']),ARRAY_A);self::check($wpdb->last_error==='');
        $meta=$wpdb->get_results($wpdb->prepare("SELECT * FROM {$wpdb->usermeta} WHERE user_id=%d ORDER BY umeta_id",$state['user']),ARRAY_A);self::check($wpdb->last_error==='');
        return ['run'=>$state['run'],'sessionCount'=>count($hashes),'tokenHashes'=>$hashes,'snapshotHash'=>hash('sha256',serialize([$row,$meta])),
            'nativeEditCap'=>false,'nativeUploadCap'=>false,'readCap'=>true,'view'=>get_user_meta($state['user'],self::POLICY,true)===self::policy(),
            'disabled'=>get_user_meta($state['user'],self::DISABLED,true)==='1']+self::domains($state);
    }
    public static function run(): void {
        global $wpdb;self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_CMS_LOGOUT_TEST_ALLOW')==='1'
            && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_');
        $run=getenv('WEACT_NEXT_CMS_LOGOUT_RUN');self::check(is_string($run) && (bool)preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run));
        $tag='nextcms_logout_'.str_replace('-','',$run);$key='weact_'.$tag;$mode=getenv('WEACT_NEXT_CMS_LOGOUT_MODE');
        if($mode==='setup'){
            self::check(get_option($key,null)===null && !get_user_by('login',$tag));
            $state=['run'=>$run,'tag'=>$tag,'user'=>0,'tokenHashes'=>[]];self::persist($key,$state);
            $id=wp_insert_user(['user_login'=>$tag,'user_pass'=>wp_generate_password(48,true,true),'user_email'=>$tag.'@example.invalid','display_name'=>'Next CMS 로그아웃 검증','role'=>'weact_client',
                'meta_input'=>[self::MARKER=>$run,self::POLICY=>self::policy()]]);
            self::check(is_int($id) && $id>0);$state['user']=$id;self::persist($key,$state);
            $cookies=[];$expiry=time()+1800;
            for($i=0;$i<3;$i++){$token=WP_Session_Tokens::get_instance($id)->create($expiry);$state['tokenHashes'][]=hash('sha256',$token);$cookies[]=wp_generate_auth_cookie($id,$expiry,'logged_in',$token);self::persist($key,$state);}
            $result=self::inspect($state);self::check($result['sessionCount']===3);
            self::emit($result+['cookieName'=>LOGGED_IN_COOKIE,'cookies'=>$cookies]);return;
        }
        $state=get_option($key,null);self::check(is_array($state) && ($state['run']??null)===$run && ($state['tag']??null)===$tag);
        // Interrupted insertion can recover only the exact UUID-marked native user.
        if(($state['user']??null)===0 && in_array($mode,['restore','cleanup'],true)){
            $candidate=get_user_by('login',$tag);
            if($candidate instanceof WP_User){self::check(get_user_meta($candidate->ID,self::MARKER,true)===$run);$state['user']=(int)$candidate->ID;self::persist($key,$state);}
            elseif($mode==='cleanup'){self::check($state===['run'=>$run,'tag'=>$tag,'user'=>0,'tokenHashes'=>[]] && delete_option($key));foreach([$key,'alloptions','notoptions']as$name)wp_cache_delete($name,'options');self::check(get_option($key,null)===null);self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);return;}
            else {self::check($state===['run'=>$run,'tag'=>$tag,'user'=>0,'tokenHashes'=>[]]);self::emit(['run'=>$run,'empty'=>true]);return;}
        }
        self::owner($state);
        if($mode==='inspect'){self::emit(self::inspect($state));return;}
        if($mode==='deny-view'){update_user_meta($state['user'],self::POLICY,self::policy(false));self::fresh($state['user']);self::check(get_user_meta($state['user'],self::POLICY,true)===self::policy(false));}
        elseif($mode==='disable'){update_user_meta($state['user'],self::DISABLED,'1');self::fresh($state['user']);self::check(get_user_meta($state['user'],self::DISABLED,true)==='1');}
        elseif($mode==='restore'){update_user_meta($state['user'],self::POLICY,self::policy());delete_user_meta($state['user'],self::DISABLED);self::fresh($state['user']);self::check(get_user_meta($state['user'],self::POLICY,true)===self::policy() && !metadata_exists('user',$state['user'],self::DISABLED));}
        elseif($mode==='cleanup'){
            self::check(get_user_meta($state['user'],self::POLICY,true)===self::policy() && !metadata_exists('user',$state['user'],self::DISABLED));
            self::inspect($state);WP_Session_Tokens::get_instance($state['user'])->destroy_all();self::check(self::inspect($state)['sessionCount']===0);
            require_once ABSPATH.'wp-admin/includes/user.php';self::check(wp_delete_user($state['user'])===true);self::fresh($state['user']);
            self::check(!get_userdata($state['user']) && !get_user_by('login',$tag)
                && (int)$wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE user_id=%d",$state['user']))===0 && $wpdb->last_error==='');
            self::check(delete_option($key));foreach([$key,'alloptions','notoptions']as$name)wp_cache_delete($name,'options');self::check(get_option($key,null)===null);
            self::emit(['run'=>$run,'residual'=>['users'=>0,'posts'=>0,'media'=>0,'projections'=>0,'options'=>0,'s3Objects'=>0]]);return;
        }else self::check(false);
        self::emit(self::inspect($state));
    }
}
NextCmsLogoutFixture::run();
