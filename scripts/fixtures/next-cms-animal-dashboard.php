<?php
declare(strict_types=1);

/** Verify-only CP86 native CLI reads. CP85 owns account/animal creation and cleanup. */
final class NextCmsAnimalDashboardFixture
{
    private static string $run='';
    private static string $phase='scope';
    private static function check(bool $ok): void {if(!$ok)throw new RuntimeException('Owned dashboard refused');}
    private static function checked($value){global $wpdb;self::check($value!==false && ($wpdb->last_error??'')==='');return$value;}
    private static function integer($value): int {
        self::check((is_int($value) || is_string($value)) && preg_match('/^(?:0|[1-9][0-9]{0,15})$/D',(string)$value)===1
            && (strlen((string)$value)<16 || strcmp((string)$value,'9007199254740991')<=0));return(int)$value;
    }
    private static function closed(): void {global $wpdb;self::check(self::integer(self::checked($wpdb->get_var('SELECT @@session.in_transaction')))===0);}
    private static function fresh(int $id): void {clean_user_cache($id);wp_cache_delete($id,'user_meta');wp_set_current_user(0);wp_set_current_user($id);}
    private static function unseal(string $value): string {
        $raw=base64_decode($value,true);self::check(is_string($raw) && strlen($raw)>28 && strlen($raw)<=8192);
        $cookie=openssl_decrypt(substr($raw,28),'aes-256-gcm',hash('sha256',wp_salt('auth'),true),OPENSSL_RAW_DATA,substr($raw,0,12),substr($raw,12,16),self::$run);
        self::check(is_string($cookie) && $cookie!=='' && strlen($cookie)<=4096);return$cookie;
    }
    private static function counts($row): array {
        self::check(is_array($row) && array_keys($row)===['total','inCare','adopted','underReview','recruiting']);$out=[];
        foreach($row as$key=>$value)$out[$key]=self::integer($value);foreach(['inCare','adopted','underReview','recruiting']as$key)self::check($out[$key]<=$out['total']);return$out;
    }
    private static function verify(): array {
        global $wpdb;self::$phase='ownership';self::closed();$compact=str_replace('-','',self::$run);$login='nextcms_animal_'.$compact;
        $state=get_option('weact_next_animal_fixture_'.$compact,null);
        self::check(is_array($state) && array_keys($state)===['run','actor','expiresAt','tokenHashes','cookieSealed','customer'] && $state['run']===self::$run
            && is_int($state['actor']) && $state['actor']>0 && is_int($state['expiresAt']) && $state['expiresAt']>time()
            && is_array($state['tokenHashes']) && count($state['tokenHashes'])===3 && count(array_unique($state['tokenHashes']))===3
            && is_string($state['cookieSealed']) && is_array($state['customer']));
        foreach($state['tokenHashes']as$hash)self::check(is_string($hash) && preg_match('/^[a-f0-9]{64}$/D',$hash)===1);
        self::fresh($state['actor']);$user=get_userdata($state['actor']);
        self::check($user instanceof WP_User && $user->user_login===$login && $user->user_email===$login.'@example.invalid' && $user->roles===['weact_operator']
            && get_user_meta($user->ID,'_weact_next_animal_fixture_run',false)===[self::$run] && get_user_meta($user->ID,'_weact_client_disabled',false)===[]);
        self::check(self::integer(self::checked($wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->usermeta} WHERE meta_key=%s AND meta_value=%s",'_weact_next_animal_fixture_run',self::$run))))===1);
        $repo=new Weact\Repository($wpdb);$owner=self::checked($repo->get(self::$run));
        self::check(is_array($owner) && $owner['public_id']===self::$run && $owner['slug']==='nextcms-name-'.$compact && $owner['name']==='합성 이름 '.$compact
            && $owner['species_code']==='dog' && $owner['deleted_at']===null && $owner['version']===1 && $owner['publication_status']==='draft'
            && $owner['protection_status']==='in_care' && $owner['adoption_status']==='available' && $owner['application_status']==='closed');
        $ledgerRaw=self::checked($wpdb->get_var($wpdb->prepare("SELECT option_value FROM {$wpdb->options} WHERE option_name=%s",Weact\DomainAnimalMutation::optionName(self::$run))));
        self::check(is_string($ledgerRaw));$ledger=json_decode($ledgerRaw,true,32,JSON_THROW_ON_ERROR);$invariant=$owner;unset($invariant['name'],$invariant['version'],$invariant['updated_at']);ksort($invariant);
        self::check(is_array($ledger) && array_keys($ledger)===['id','run','actor','expiresAt','invariantHash','receipts'] && $ledger['id']===self::$run && $ledger['run']===self::$run
            && $ledger['actor']===$state['actor'] && $ledger['expiresAt']===$state['expiresAt'] && $ledger['invariantHash']===hash('sha256',serialize($invariant)) && $ledger['receipts']===[]);
        self::$phase='session';$cookie=self::unseal($state['cookieSealed']);self::check(wp_validate_auth_cookie($cookie,'logged_in')===$user->ID);
        $parts=wp_parse_auth_cookie($cookie,'logged_in');self::check(is_array($parts) && is_string($parts['token']??null) && hash('sha256',$parts['token'])===$state['tokenHashes'][0]);
        $_COOKIE[LOGGED_IN_COOKIE]=$cookie;self::fresh($user->ID);self::check(Weact\DomainAnimalBridge::session()['actor']['id']===$user->ID && weact_role()==='operator');
        self::$phase='parity';
        // Independent COUNT(CASE...) aggregate, not the production SUM expression.
        $prefix=$wpdb->prefix.'weact_';$recruiting=Weact\Policy::publicTabWhere('available','a');$expected=self::counts(self::checked($wpdb->get_row("SELECT COUNT(*) AS total, COUNT(CASE WHEN a.protection_status='in_care' THEN 1 END) AS inCare, COUNT(CASE WHEN a.adoption_status='adopted' THEN 1 END) AS adopted, COUNT(CASE WHEN a.application_status='under_review' THEN 1 END) AS underReview, COUNT(CASE WHEN $recruiting THEN 1 END) AS recruiting FROM {$prefix}animals a JOIN {$prefix}species s ON s.id=a.species_id WHERE a.deleted_at IS NULL AND a.protection_status<>'deceased'",ARRAY_A)));
        $aggregate=0;$writes=0;$filter=static function($sql)use(&$aggregate,&$writes,$prefix){
            if(str_starts_with($sql,'SELECT COUNT(*) AS total, COALESCE(SUM(') && str_contains($sql,"FROM {$prefix}animals a JOIN {$prefix}species s"))++$aggregate;
            if(preg_match('/^\s*(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP)\b/i',$sql))++$writes;return$sql;
        };
        add_filter('query',$filter,PHP_INT_MAX);try{$value=Weact\DomainAnimalDashboard::summary();}finally{remove_filter('query',$filter,PHP_INT_MAX);}
        self::check(is_array($value) && array_keys($value)===['counts','asOf'] && $value['counts']===$expected && is_string($value['asOf'])
            && preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/D',$value['asOf'])===1 && abs(time()-strtotime($value['asOf']))<=5 && $aggregate===1 && $writes===0);
        self::$phase='invalid-query';$invalid=Weact\DomainAnimalDashboard::summary(['q'=>'invalid']);self::check($invalid instanceof WP_Error && $invalid->get_error_data()['status']===400);
        self::$phase='disabled';
        try{self::check(add_user_meta($user->ID,'_weact_client_disabled','1',true)!==false);self::fresh($user->ID);
            $disabled=Weact\DomainAnimalDashboard::summary();self::check($disabled instanceof WP_Error && $disabled->get_error_data()['status']===401);}
        finally{self::fresh($user->ID);$disabledMeta=get_user_meta($user->ID,'_weact_client_disabled',false);
            if($disabledMeta!==[])self::check($disabledMeta===['1'] && delete_user_meta($user->ID,'_weact_client_disabled','1'));
            self::fresh($user->ID);self::check(get_user_meta($user->ID,'_weact_client_disabled',false)===[]);}
        self::$phase='unchanged';self::check(self::checked($repo->get(self::$run))===$owner && get_option('weact_next_animal_fixture_'.$compact,null)===$state);
        self::check(self::checked($wpdb->get_var($wpdb->prepare("SELECT option_value FROM {$wpdb->options} WHERE option_name=%s",Weact\DomainAnimalMutation::optionName(self::$run))))===$ledgerRaw);self::closed();
        return ['countParity'=>true,'queryCount'=>1,'disabledDenied'=>true,'versionUnchanged'=>true,'transactionClosed'=>true];
    }
    public static function run(): void {
        global $wpdb;$suppressed=$wpdb->suppress_errors(true);$shown=$wpdb->hide_errors();ini_set('display_errors','0');$originalCookie=$_COOKIE[LOGGED_IN_COOKIE]??null;$originalScope=getenv('WEACT_NEXT_CMS_WRITE_SCOPE');
        try{
            $run=getenv('WEACT_NEXT_ANIMAL_DASHBOARD_RUN');self::check(is_string($run) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)===1);self::$run=$run;
            $dbHost=getenv('WORDPRESS_DB_HOST');$endpoint=getenv('WEACT_S3_ENDPOINT');
            self::check(getenv('WEACT_STAGE_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_ANIMAL_NAME_TEST_ALLOW')==='1' && getenv('WEACT_NEXT_ANIMAL_DASHBOARD_TEST_ALLOW')==='1'
                && getenv('WEACT_DATA_SCOPE')==='weact-new' && wp_get_environment_type()==='staging' && $wpdb->prefix==='weactnew_' && $originalScope==='disabled'
                && getenv('WEACT_WORKER_ENABLED')==='0' && is_string($dbHost) && preg_match('/^stage\.devfor\.link(?::[0-9]{1,5})?$/D',$dbHost)===1
                && is_string($endpoint) && parse_url($endpoint,PHP_URL_HOST)==='stage.devfor.link');
            $out=['run'=>self::$run,'result'=>'PASS','phase'=>'verify']+self::verify();
        }catch(Throwable $error){$out=['run'=>self::$run,'result'=>'FAIL','phase'=>self::$phase];}
        finally{if($originalCookie===null)unset($_COOKIE[LOGGED_IN_COOKIE]);else $_COOKIE[LOGGED_IN_COOKIE]=$originalCookie;wp_set_current_user(0);$wpdb->suppress_errors($suppressed);$wpdb->show_errors($shown);}
        echo 'WEACT_ANIMAL_DASHBOARD_JSON='.json_encode($out,JSON_THROW_ON_ERROR)."\n";
    }
}
NextCmsAnimalDashboardFixture::run();
