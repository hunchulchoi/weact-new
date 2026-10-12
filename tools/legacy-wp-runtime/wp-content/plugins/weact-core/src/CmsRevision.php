<?php
declare(strict_types=1);
namespace Weact;

/** Private managed history. Restore selects native bytes, never submitted HTML or status. */
final class CmsRevision
{
    private const RESOURCES=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
    private const UUID='/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D';
    private const HASH='/^sha256:[a-f0-9]{64}$/D';
    public static function input(array $input): array|\WP_Error
    {
        $keys=array_keys($input);sort($keys);$expected=['id','resource','version','revisionId','revisionVersion','mutationId'];sort($expected);
        if($keys!==$expected || !is_string($input['id']) || !preg_match('/^wp:[1-9][0-9]{0,14}$/D',$input['id'])
            || !is_string($input['resource']) || !in_array($input['resource'],self::RESOURCES,true)
            || !is_string($input['version']) || !preg_match(self::HASH,$input['version'])
            || !is_int($input['revisionId']) || $input['revisionId']<1 || $input['revisionId']>9007199254740991
            || !is_string($input['revisionVersion']) || !preg_match(self::HASH,$input['revisionVersion'])
            || !is_string($input['mutationId']) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$input['mutationId']))return CmsMutation::error('INVALID_REQUEST',400);
        $out=[];foreach(['id','resource','version','revisionId','revisionVersion','mutationId']as$key)$out[$key]=$input[$key];return $out;
    }
    public static function authorize(\WP_Post $post): array|\WP_Error
    {
        $actor=get_current_user_id();$run=get_post_meta($post->ID,'_weact_next_cms_fixture_run',true);$resource='stories.'.CmsCategory::category($post);$uuid=get_post_meta($post->ID,'_weact_public_id',true);
        if(!CmsMutation::enabled() || $actor<1 || $post->post_type!=='weact_story' || !in_array($post->post_status,['draft','publish'],true)
            || (int)$post->post_author!==$actor || $post->post_password!=='' || !is_string($run) || !preg_match(self::UUID,$run)
            || !is_string($uuid) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$uuid)
            || !in_array($resource,self::RESOURCES,true) || !CmsMutation::editable($post))return CmsMutation::error('FORBIDDEN',403);
        $owner=CmsBridge::postFor($resource,$post->ID,'edit');if($owner instanceof \WP_Error)return $owner;
        $grant=get_user_meta($actor,'_weact_next_cms_fixture_restore_grant',true);
        if(!is_array($grant) || count($grant)!==4 || array_diff(array_keys($grant),['version','run','resources','expiresAt'])
            || ($grant['version']??null)!==1 || ($grant['run']??null)!==$run || !is_int($grant['expiresAt']??null)
            || $grant['expiresAt']<=time() || $grant['expiresAt']>time()+3600 || !is_array($grant['resources']??null)
            || !array_is_list($grant['resources']) || !$grant['resources'] || count($grant['resources'])>5)return CmsMutation::error('FORBIDDEN',403);
        $seen=[];foreach($grant['resources']as$value){if(!is_string($value) || !in_array($value,self::RESOURCES,true) || isset($seen[$value]))return CmsMutation::error('FORBIDDEN',403);$seen[$value]=true;}
        return isset($seen[$resource])?$grant:CmsMutation::error('FORBIDDEN',403);
    }
    private static function date($value): bool
    {
        if(!is_string($value))return false;$date=\DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$value,new \DateTimeZone('UTC'));
        return $date && $date->format('Y-m-d H:i:s')===$value && $value!=='0000-00-00 00:00:00';
    }
    public static function record(\WP_Post $owner,int $id): array|\WP_Error
    {
        $revision=get_post($id);
        if(!$revision instanceof \WP_Post || $revision->post_type!=='revision' || (int)$revision->post_parent!==$owner->ID)return CmsMutation::error('NOT_FOUND',404);
        $featuredRows=get_post_meta($id,'_weact_next_cms_revision_featured',false);$lifeRows=get_post_meta($id,'_weact_next_cms_revision_lifecycle',false);
        if(count($featuredRows)!==1 || count($lifeRows)!==1)return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        $featured=$featuredRows[0];$life=$lifeRows[0];
        if((int)$revision->post_author!==(int)$owner->post_author || $revision->post_status!=='inherit' || $revision->post_password!=='' || wp_is_post_autosave($revision)
            || !(is_int($featured) && $featured>=0 && $featured<=9007199254740991 || is_string($featured) && preg_match('/^(?:0|[1-9][0-9]{0,15})$/D',$featured) && (int)$featured<=9007199254740991)
            || !is_array($life) || count($life)!==4 || array_diff(array_keys($life),['version','status','date','dateGmt'])
            || ($life['version']??null)!==1 || !in_array($life['status']??null,['draft','publish'],true) || !self::date($life['date']??null) || !self::date($life['dateGmt']??null)
            || !mb_check_encoding($revision->post_title,'UTF-8') || trim($revision->post_title)!==$revision->post_title || $revision->post_title===''
            || mb_strlen($revision->post_title,'UTF-8')>300 || strlen($revision->post_title)>1200 || strip_tags($revision->post_title)!==$revision->post_title
            || preg_match('/[\x00-\x1f\x7f]|\[(?:\/?[a-z][\w-]*)(?:\s|\])/i',$revision->post_title)
            || !mb_check_encoding($revision->post_content,'UTF-8') || strlen($revision->post_content)>2097152 || !CmsMutation::supported($revision->post_content,$owner))return CmsMutation::error('UNSUPPORTED_CONTENT',422);
        $version='sha256:'.hash('sha256',serialize([$revision->ID,$revision->post_parent,$revision->post_type,$revision->post_status,$revision->post_author,$revision->post_password,$revision->post_name,
            $revision->post_title,$revision->post_content,$revision->post_excerpt,$revision->post_date,$revision->post_date_gmt,$revision->post_modified,$revision->post_modified_gmt,$featuredRows,$lifeRows]));
        return ['post'=>$revision,'featuredId'=>(int)$featured,'lifecycle'=>$life,'version'=>$version];
    }
    public static function summary(\WP_Post $owner,\WP_Post $revision): array
    {
        $record=self::record($owner,$revision->ID);
        return $record instanceof \WP_Error?['status'=>null,'restorable'=>false]:['revisionVersion'=>$record['version'],'status'=>$record['lifecycle']['status'],'restorable'=>true];
    }
    public static function detail(array $query): array|\WP_Error
    {
        if(count($query)!==3 || array_diff(array_keys($query),['resource','id','revisionId']) || !is_string($query['resource']??null)
            || !in_array($query['resource'],self::RESOURCES,true))return CmsMutation::error('INVALID_REQUEST',400);
        foreach(['id','revisionId']as$key)if(!is_string($query[$key]??null) || !preg_match('/^[1-9][0-9]{0,15}$/D',$query[$key]) || (int)$query[$key]>9007199254740991)return CmsMutation::error('INVALID_REQUEST',400);
        $id=(int)$query['id'];$rid=(int)$query['revisionId'];$post=CmsBridge::postFor($query['resource'],$id,'edit');if($post instanceof \WP_Error)return $post;
        $grant=self::authorize($post);if($grant instanceof \WP_Error)return $grant;$version=CmsBridge::version($post);$record=self::record($post,$rid);if($record instanceof \WP_Error)return $record;
        $session=CmsBridge::refreshSession();if($session instanceof \WP_Error)return $session;
        foreach([$id,$rid]as$value){clean_post_cache($value);wp_cache_delete($value,'post_meta');}
        $fresh=CmsBridge::postFor($query['resource'],$id,'edit');if($fresh instanceof \WP_Error)return $fresh;
        $freshGrant=self::authorize($fresh);if($freshGrant instanceof \WP_Error)return $freshGrant;
        $current=self::record($fresh,$rid);if($current instanceof \WP_Error)return $current;
        if($freshGrant!==$grant || CmsBridge::version($fresh)!==$version || $current['version']!==$record['version'])return CmsMutation::error('CONFLICT',409);
        $photos=0;$walk=static function(array $blocks)use(&$walk,&$photos,$fresh){foreach($blocks as$block){
            if(($block['blockName']??null)==='core/image')$photos++;
            if(($block['blockName']??null)==='core/html' && ($block['attrs']['weactLinkCard']??null)===3
                && CmsEditorLinkCard::thumbnail($block,$fresh)!==null)$photos++;
            if(!empty($block['innerBlocks']))$walk($block['innerBlocks']);
        }};$walk(parse_blocks($current['post']->post_content));
        // Close online authority once more after the second private metadata/body scan.
        $session=CmsBridge::refreshSession();if($session instanceof \WP_Error)return $session;clean_post_cache($id);wp_cache_delete($id,'post_meta');
        $final=CmsBridge::postFor($query['resource'],$id,'edit');if($final instanceof \WP_Error)return $final;
        $finalGrant=self::authorize($final);if($finalGrant instanceof \WP_Error)return $finalGrant;
        if($finalGrant!==$grant || CmsBridge::version($final)!==$version)return CmsMutation::error('CONFLICT',409);
        return ['contentId'=>'wp:'.$id,'resource'=>$query['resource'],'version'=>$version,'revisionId'=>$rid,'revisionVersion'=>$current['version'],
            'title'=>$current['post']->post_title,'modifiedAt'=>$current['post']->post_modified_gmt==='0000-00-00 00:00:00'?null:str_replace(' ','T',$current['post']->post_modified_gmt).'Z',
            'status'=>$current['lifecycle']['status'],'html'=>$current['post']->post_content,'featuredMediaId'=>$current['featuredId'],'photoCount'=>$photos,'restorable'=>true];
    }
}
