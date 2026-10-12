<?php
declare(strict_types=1);
namespace Weact;

/** Native WP attachments backed by private S3 objects, never upload-directory URLs.
 * The web server must deny /wp-content/uploads/ (including the short native move
 * before add_attachment). Object retention is independent of WP attachment life.
 */
final class CmsMedia
{
    public const META='_weact_cms_media';
    private const FENCE='_weact_cms_media_fenced';
    private const VARIANTS=['card_320','card_640','detail_960','detail_1600'];
    private $storageFactory;
    private array $validated=[];
    private static ?array $bridgeCreation=null;
    public function __construct(?callable $storageFactory=null)
    {
        $this->storageFactory=$storageFactory??static fn()=>new Storage();
    }
    public function register(): void
    {
        add_filter('wp_handle_upload_prefilter',[$this,'prefilter']);
        add_filter('wp_handle_sideload_prefilter',[$this,'prefilter']);
        add_action('add_attachment',[$this,'offload']);
        add_filter('wp_generate_attachment_metadata',[$this,'metadata'],20,3);
        add_filter('wp_get_attachment_url',[$this,'attachmentUrl'],20,2);
        add_filter('image_downsize',[$this,'downsize'],20,3);
        add_filter('wp_calculate_image_srcset',[$this,'srcset'],20,5);
        add_filter('wp_calculate_image_srcset_meta',[$this,'srcsetMeta'],20,4);
        add_filter('rest_prepare_attachment',[$this,'restAttachment'],20,3);
        add_filter('wp_prepare_attachment_for_js',[$this,'jsAttachment'],20,3);
        add_filter('wp_insert_post_data',[$this,'stripSavedNonces'],20);
        add_action('delete_attachment',[$this,'fence']);
        add_action('wp_trash_post',[$this,'fence']);
        add_filter('map_meta_cap',[$this,'attachmentCaps'],20,4);
        add_action('rest_api_init',function():void {
            register_rest_route('weact/v1','/cms-media/(?P<owner>0|[1-9][0-9]*)/(?P<attachment>[1-9][0-9]*)/(?P<uuid>[0-9a-f-]{36})/v(?P<version>[1-9][0-9]*)/(?P<sha>[0-9a-f]{64})/(?P<variant>card_320|card_640|detail_960|detail_1600)\.webp',[
                'methods'=>'GET','permission_callback'=>'__return_true','callback'=>[$this,'serve']
            ]);
        });
        add_filter('rest_pre_serve_request',function($served,$result,$request){
            if(!$served && (str_starts_with($request->get_route(),'/weact/v1/cms-media/') || $request->get_route()==='/weact/v1/next-cms/media')
                && $result->get_status()===200 && ($result->get_headers()['Content-Type']??'')==='image/webp'){
                if($request->get_method()!=='HEAD')echo $result->get_data();return true;
            }
            return $served;
        },20,3);
    }
    public function prefilter(array $file): array
    {
        if(!empty($file['error']))return $file;
        try{
            if(!Cms::canManage() || !current_user_can('upload_files'))throw new \DomainException();
            $size=$file['size']??0;
            if(!is_int($size) || $size<12 || $size>ImageProcessor::LIMIT)throw new \DomainException();
            $bytes=$this->readFile((string)($file['tmp_name']??''));
            if(strlen($bytes)!==$size)throw new \DomainException();
            $mime=(string)($file['type']??'');
            $ext=strtolower(pathinfo((string)($file['name']??''),PATHINFO_EXTENSION));
            if(!in_array($ext,['jpg','jpeg','png','webp'],true))throw new \DomainException();
            $variants=ImageProcessor::process($bytes,$mime);
            // Reuse the bounded decoding result only for the exact accepted bytes.
            $this->validated[hash('sha256',$bytes)]=$variants;
        }catch(\Throwable $e){$file['error']='CMS images require a valid JPEG, PNG or WebP up to 20 MB and upload permission.';}
        return $file;
    }
    private function readFile(string $file): string
    {
        if($file==='' || !is_file($file) || !is_readable($file) || is_link($file))throw new \RuntimeException('CMS image file unavailable');
        $bytes=file_get_contents($file,false,null,0,ImageProcessor::LIMIT+1);
        if($bytes===false || strlen($bytes)>ImageProcessor::LIMIT)throw new \RuntimeException('CMS image byte limit');
        return $bytes;
    }
    public function offload(int $id): void
    {
        $post=get_post($id);
        if(!$post || $post->post_type!=='attachment')return;
        if(self::$bridgeCreation!==null && $this->matchesBridgeCreation($post))return;
        $file=get_attached_file($id,true);
        $uploads=wp_get_upload_dir();$base=realpath($uploads['basedir']??'');$path=is_string($file)?realpath($file):false;
        if(!$base || !$path || !str_starts_with($path,$base.DIRECTORY_SEPARATOR) || is_link($file))throw new \RuntimeException('CMS image file unavailable');
        try{
            if(!Cms::canManage() || !current_user_can('upload_files'))throw new \DomainException();
            $bytes=$this->readFile($path);$hash=hash('sha256',$bytes);
            $mime=(new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
            $variants=$this->validated[$hash]??ImageProcessor::process($bytes,$mime);
            unset($this->validated[$hash]);
            $manifest=$this->storePrepared($bytes,$mime,wp_generate_uuid4(),$variants,($this->storageFactory)());
            $uuid=$manifest['uuid'];$version=$manifest['version'];
            update_post_meta($id,self::META,$manifest);
            if(get_post_meta($id,self::META,true)!==$manifest)throw new \RuntimeException();
            $marker='weact-cms-private/'.$uuid.'/v'.$version.'/detail_1600.webp';
            update_post_meta($id,'_wp_attached_file',$marker);
            if(get_post_meta($id,'_wp_attached_file',true)!==$marker)throw new \RuntimeException();
        }catch(\Throwable $e){
            update_post_meta($id,self::FENCE,'1');
            // add_attachment is synchronous: an exception prevents native REST or
            // media_handle_upload from returning a successful attachment response.
            throw new \RuntimeException('CMS image upload failed');
        }finally{
            // Never leave originals/static derivatives in the upload directory.
            if(is_file($path) && !unlink($path))throw new \RuntimeException('CMS image local cleanup failed');
        }
    }
    /** Trusted PHP storage kernel shared by native uploads and the fixture bridge. */
    public function storePrepared(string $bytes,string $mime,string $uuid,array $variants,object $store): array
    {
        if(!preg_match('/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/D',$uuid))throw new \RuntimeException('Invalid media identity');
        $ext=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$mime]??null;
        if($ext===null || strlen($bytes)<12 || strlen($bytes)>ImageProcessor::LIMIT)throw new \DomainException('Invalid image');
        // Validate the prepared output before the first object mutation.
        foreach(self::VARIANTS as$name){
            $v=$variants[$name]??null;
            if(!is_array($v) || !is_string($v['bytes']??null) || strlen($v['bytes'])<12 || strlen($v['bytes'])>ImageProcessor::LIMIT
                || ($v['mime']??null)!=='image/webp' || hash('sha256',$v['bytes'])!==($v['sha256']??null)
                || !is_int($v['width']??null) || !is_int($v['height']??null) || $v['width']<1 || $v['width']>1600 || $v['height']<1 || $v['height']>16384)
                throw new \RuntimeException('Invalid prepared image');
        }
        $original="cms/originals/$uuid/v1/source.$ext";
        $manifest=['uuid'=>$uuid,'version'=>1,'original'=>['key'=>$original,'sha256'=>hash('sha256',$bytes),'mime'=>$mime,'bytes'=>strlen($bytes)],'variants'=>[]];
        $store->put('originals',$original,$bytes,$mime);
        foreach(self::VARIANTS as$name){
            $v=$variants[$name];$key="cms/derivatives/$uuid/v1/".ImageProcessor::VERSION."/$name.webp";
            $store->put('derivatives',$key,$v['bytes'],'image/webp');
            $manifest['variants'][$name]=['key'=>$key,'sha256'=>$v['sha256'],'width'=>$v['width'],'height'=>$v['height'],'bytes'=>strlen($v['bytes']),'mime'=>'image/webp'];
        }
        return $manifest;
    }
    private function matchesBridgeCreation(\WP_Post $post): bool
    {
        $context=self::$bridgeCreation;
        return $context!==null && $post->post_type==='attachment' && $post->post_status==='inherit'
            && ($post->post_name??null)===$context['name'] && ($post->post_mime_type??null)===$context['mime']
            && (int)$post->post_parent===$context['owner'] && (int)$post->post_author===$context['actor']
            && get_current_user_id()===$context['actor'] && get_post_meta($post->ID,self::META,true)===$context['manifest']
            && get_post_meta($post->ID,'_weact_next_cms_pending_media',true)===$context['pending']
            && get_post_meta($post->ID,'_wp_attached_file',true)===$context['marker'] && $this->manifest((int)$post->ID)!==null;
    }
    /** Called only inside CmsUpload's owner transaction. No local original is created. */
    public function insertBridgeAttachment(\WP_Post $owner,string $resource,array $manifest,array $pending,int &$createdId): int
    {
        if(self::$bridgeCreation!==null || (int)$owner->post_author!==get_current_user_id()
            || ($pending['owner']??null)!==(int)$owner->ID || ($pending['actor']??null)!==get_current_user_id()
            || ($pending['resource']??null)!==$resource)throw new \DomainException('Invalid upload binding');
        $marker='weact-cms-private/'.$manifest['uuid'].'/v'.$manifest['version'].'/detail_1600.webp';
        self::$bridgeCreation=['owner'=>(int)$owner->ID,'actor'=>get_current_user_id(),'manifest'=>$manifest,'pending'=>$pending,'marker'=>$marker,'name'=>'next-cms-upload-'.$manifest['uuid'],'mime'=>$manifest['original']['mime']];
        $tracker=function($id)use(&$createdId):void{$post=get_post($id);if($post instanceof \WP_Post && $this->matchesBridgeCreation($post))$createdId=(int)$id;};
        add_action('add_attachment',$tracker,PHP_INT_MIN);
        try {
            $id=wp_insert_attachment(wp_slash(['post_title'=>'Next CMS 사진','post_name'=>'next-cms-upload-'.$manifest['uuid'],
                'post_status'=>'inherit','post_author'=>get_current_user_id(),'post_mime_type'=>$manifest['original']['mime'],
                'meta_input'=>[self::META=>$manifest,'_weact_next_cms_pending_media'=>$pending,'_wp_attached_file'=>$marker]]),false,(int)$owner->ID,true);
            if(is_wp_error($id) || !is_int($id) || $id<1 || !$this->matchesBridgeCreation(get_post($id)))throw new \RuntimeException('Attachment write failed');
            $createdId=$id;$metadata=$this->metadata([],$id);update_post_meta($id,'_wp_attachment_metadata',$metadata);
            if(get_post_meta($id,'_wp_attachment_metadata',true)!==$metadata)throw new \RuntimeException('Attachment metadata failed');
            return $id;
        } finally { remove_action('add_attachment',$tracker,PHP_INT_MIN);self::$bridgeCreation=null; }
    }
    /** Returns derivative identities only; the caller owns authorization. */
    public function bridgeAsset(\WP_Post $owner,string $resource,int $id): ?array
    {
        $m=$this->manifest($id);if(!$m || $m['variants']['detail_960']['width']>960)return null;
        $identity=static fn(string $variant)=>['resource'=>$resource,'id'=>'wp:'.$owner->ID,'attachment'=>$id,
            'uuid'=>$m['uuid'],'version'=>$m['version'],'sha'=>$m['variants'][$variant]['sha256'],'variant'=>$variant];
        $image=$m['variants']['detail_960'];
        return ['id'=>$id,'alt'=>'','caption'=>'','width'=>$image['width'],'height'=>$image['height'],
            'thumbnail'=>$identity('card_320'),'image'=>$identity('detail_960')];
    }
    /** Trusted writer identity resolution; callers hold owner and attachment row locks. */
    public function photoForSave(\WP_Post $owner,string $resource,array $identity): ?array
    {
        $id=$identity['attachment'];$this->fresh($id,0);$m=$this->manifest($id);
        if(!$m || $m['uuid']!==$identity['uuid'] || $m['version']!==$identity['version']
            || $m['variants']['detail_960']['sha256']!==$identity['sha'] || !$this->bridgeUses($owner,$id,$resource))return null;
        $pending=get_post_meta($id,CmsUpload::PENDING,true);
        if(is_array($pending) && ($pending['state']??null)==='pending' && !CmsUpload::mayReadPending($owner,$id,$resource))return null;
        return ['manifest'=>$m,'pending'=>$pending];
    }
    /** Managed revision caller holds owner/attachment locks; saved bytes need no new upload receipt. */
    public function photoForRestore(\WP_Post $owner,string $resource,array $identity): ?array
    {
        $id=$identity['attachment'];$this->fresh($id,0);$m=$this->manifest($id);$asset=get_post($id);$pending=get_post_meta($id,CmsUpload::PENDING,true);$run=get_post_meta($owner->ID,'_weact_next_cms_fixture_run',true);
        if(!$m || !$asset instanceof \WP_Post || $asset->post_status!=='inherit' || (int)$asset->post_parent!==$owner->ID
            || !in_array($owner->post_type,Cms::TYPES,true) || !in_array($owner->post_status,['draft','publish'],true)
            || !is_string($run) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D',$run)
            || (int)$owner->post_author!==get_current_user_id() || (int)$asset->post_author!==get_current_user_id()
            || $m['uuid']!==$identity['uuid'] || $m['version']!==$identity['version'] || $m['variants']['detail_960']['sha256']!==$identity['sha']
            || !is_array($pending) || count($pending)!==9 || array_diff(array_keys($pending),['version','owner','resource','actor','fixtureRun','expiresAt','mutationId','requestHash','state'])
            || ($pending['version']??null)!==1 || ($pending['state']??null)!=='saved' || ($pending['owner']??null)!==$owner->ID
            || ($pending['resource']??null)!==$resource || ($pending['actor']??null)!==get_current_user_id()
            || ($pending['fixtureRun']??null)!==$run
            || !is_int($pending['expiresAt']??null) || $pending['expiresAt']<1
            || !is_string($pending['mutationId']??null) || !preg_match('/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D',$pending['mutationId'])
            || !is_string($pending['requestHash']??null) || !preg_match('/^[a-f0-9]{64}$/D',$pending['requestHash']))return null;
        return ['manifest'=>$m,'pending'=>$pending];
    }
    private function bridgeUses(\WP_Post $post,int $id,string $resource): bool
    {
        return $this->uses($post,$id) || (class_exists(CmsUpload::class) && CmsUpload::mayReadPending($post,$id,$resource));
    }
    public function fence(int $id): void
    {
        $post=get_post($id);
        if($post && $post->post_type==='attachment'){
            update_post_meta($id,self::FENCE,'1');
            if(get_post_meta($id,self::FENCE,true)!=='1')throw new \RuntimeException('CMS image access fence failed');
        }
    }
    public function attachmentCaps(array $caps,string $cap,int $userId,array $args): array
    {
        if(in_array($cap,['edit_post','delete_post'],true) && !empty($args[0]) && $this->manifest((int)$args[0],true))return ['edit_weact_contents'];
        return $caps;
    }
    private function manifest(int $id,bool $includeFenced=false,?\WP_Post $snapshot=null): ?array
    {
        $post=$snapshot??get_post($id);
        if(!$post || $post->post_type!=='attachment' || (!$includeFenced && ($post->post_status==='trash' || get_post_meta($id,self::FENCE,true)!=='')))return null;
        $m=get_post_meta($id,self::META,true);
        if(!is_array($m) || !is_string($m['uuid']??null) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/D',$m['uuid']??'') || !is_int($m['version']??null) || $m['version']<1)return null;
        if(get_post_meta($id,'_wp_attached_file',true)!=='weact-cms-private/'.$m['uuid'].'/v'.$m['version'].'/detail_1600.webp')return null;
        foreach(self::VARIANTS as$name){
            $v=$m['variants'][$name]??null;
            if(!is_array($v) || ($v['key']??null)!=="cms/derivatives/{$m['uuid']}/v{$m['version']}/".ImageProcessor::VERSION."/$name.webp"
                || ($v['mime']??null)!=='image/webp' || !is_string($v['sha256']??null) || !preg_match('/^[0-9a-f]{64}$/D',$v['sha256']??'')
                || !is_int($v['width']??null) || !is_int($v['height']??null) || $v['width']<1 || $v['height']<1 || $v['width']>1600 || $v['height']>16384
                || !is_int($v['bytes']??null) || $v['bytes']<12 || $v['bytes']>ImageProcessor::LIMIT)return null;
        }
        return $m;
    }
    public function metadata($metadata,int $id,$context=null): array
    {
        $m=$this->manifest($id);if(!$m)return [];
        $main=$m['variants']['detail_1600'];$sizes=[];
        foreach(['thumbnail'=>'card_320','medium'=>'card_640','large'=>'detail_960','full'=>'detail_1600']as$size=>$variant){
            $v=$m['variants'][$variant];$sizes[$size]=['file'=>$variant.'.webp','width'=>$v['width'],'height'=>$v['height'],'mime-type'=>'image/webp','filesize'=>$v['bytes']];
        }
        return ['width'=>$main['width'],'height'=>$main['height'],'file'=>'weact-cms-private/'.$m['uuid'].'/v'.$m['version'].'/detail_1600.webp','filesize'=>$main['bytes'],'sizes'=>$sizes,'image_meta'=>[]];
    }
    private function uses($post,int $id,bool $parentFallback=false,?\WP_Post $snapshot=null): bool
    {
        if(!$post || !in_array($post->post_type,Cms::TYPES,true))return false;
        $attachment=$snapshot??get_post($id);
        if($parentFallback && $attachment && (int)$attachment->post_parent===(int)$post->ID)return true;
        if((int)get_post_thumbnail_id($snapshot!==null?$post:$post->ID)===$id)return true;
        $walk=function(array $blocks)use(&$walk,$id,$post):bool{
            foreach($blocks as$b){
                if(($b['blockName']??'')==='core/html' && class_exists(CmsEditorLinkCard::class)){
                    $thumbnail=CmsEditorLinkCard::thumbnail($b,$post);
                    if($thumbnail!==null && $thumbnail['id']===$id)return true;
                }
                if(($b['blockName']??'')==='core/image' && (int)($b['attrs']['id']??0)===$id)return true;
                if(($b['blockName']??'')==='core/cover' && (int)($b['attrs']['id']??0)===$id)return true;
                if(($b['blockName']??'')==='core/media-text' && (int)($b['attrs']['mediaId']??0)===$id)return true;
                if(($b['blockName']??'')==='core/gallery' && is_array($b['attrs']['ids']??null) && in_array($id,array_map('intval',$b['attrs']['ids']),true))return true;
                if(!empty($b['innerBlocks']) && $walk($b['innerBlocks']))return true;
            }
            return false;
        };
        return $walk(parse_blocks($post->post_content));
    }
    private function owner(int $id,?int $preferred=null): int
    {
        if($preferred!==null){$p=get_post($preferred);return Cms::isPublicPost($p) && $this->uses($p,$id)?$preferred:0;}
        $attachment=get_post($id);$parent=$attachment?(int)$attachment->post_parent:0;
        if($parent && Cms::isPublicPost(get_post($parent)) && $this->uses(get_post($parent),$id))return $parent;
        // URL discovery is bounded; the explicit renderBody owner path has no
        // discovery limit. Every generated URL is authorized again when served.
        foreach(get_posts(['post_type'=>Cms::TYPES,'post_status'=>'publish','posts_per_page'=>200,'orderby'=>'ID','order'=>'DESC','no_found_rows'=>true])as$p){
            if(Cms::isPublicPost($p) && $this->uses($p,$id))return (int)$p->ID;
        }
        return 0;
    }
    private function url(int $id,string $variant,?int $owner=null,bool $private=false): string
    {
        $m=$this->manifest($id);if(!$m || !isset($m['variants'][$variant]))return '';
        $owner=$owner??$this->owner($id);
        $v=$m['variants'][$variant];
        $url=rest_url("weact/v1/cms-media/$owner/$id/{$m['uuid']}/v{$m['version']}/{$v['sha256']}/$variant.webp");
        if($private)$url.=(str_contains($url,'?')?'&':'?').'_wpnonce='.rawurlencode(wp_create_nonce('wp_rest'));
        return $url;
    }
    /** Public board projection; authentication never makes a draft eligible.
     * URLs bind the exact saved owner and derivative identity. Bytes remain
     * protected by serve()'s fresh publication/reference/integrity checks.
     */
    public static function publicImage(int $attachmentId,int $postId,string $variant='card_640'): ?array
    {
        if($attachmentId<1 || $postId<1 || !in_array($variant,self::VARIANTS,true))return null;
        try{
            $self=new self();$self->fresh($attachmentId,$postId);
            $post=get_post($postId);$m=$self->manifest($attachmentId);
            if(!$m || !Cms::isPublicPost($post) || !$self->uses($post,$attachmentId))return null;
            return self::publicProjection($attachmentId,$postId,$variant,$m);
        }catch(\Throwable $e){return null;}
    }
    /** @internal Caller supplies fresh bounded SQL snapshots and retains final raw
     * owner/attachment/metadata publication fences and a bounded fixed-key metadata
     * reader (including absent values). No post cache is loaded by this helper.
     * This is not a REST grant and cannot authorize a draft or an unreferenced asset.
     */
    public static function publicImageFromSnapshots(\WP_Post $owner,\WP_Post $attachment,string $variant='card_640'): ?array
    {
        if((int)$owner->ID<1 || (int)$attachment->ID<1 || !in_array($variant,self::VARIANTS,true))return null;
        foreach(['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576]as$key=>$limit)if(!is_string($owner->$key??null)||strlen($owner->$key)>$limit||!preg_match('//u',$owner->$key))return null;
        try{
            $owner=clone $owner;$owner->filter='raw';
            $self=new self();$id=(int)$attachment->ID;$m=$self->manifest($id,false,$attachment);
            if(!$m || !Cms::isPublicPost($owner) || !$self->uses($owner,$id,false,$attachment))return null;
            return self::publicProjection($id,(int)$owner->ID,$variant,$m);
        }catch(\Throwable $e){return null;}
    }
    private static function publicProjection(int $attachmentId,int $postId,string $variant,array $m): array
    {
        $makeUrl=static function(string $name)use($attachmentId,$postId,$m):string{
            $v=$m['variants'][$name];
            return rest_url("weact/v1/cms-media/$postId/$attachmentId/{$m['uuid']}/v{$m['version']}/{$v['sha256']}/$name.webp");
        };
        $set=[];
        foreach(str_starts_with($variant,'card_')?['card_320','card_640']:['detail_960','detail_1600']as$name){
            $width=$m['variants'][$name]['width'];$set[$width]=$makeUrl($name).' '.$width.'w';
        }
        $alt=get_post_meta($attachmentId,'_wp_attachment_image_alt',true);
        $alt=is_string($alt)?trim(function_exists('wp_strip_all_tags')?wp_strip_all_tags($alt):strip_tags($alt)):'';
        $v=$m['variants'][$variant];
        return ['url'=>$makeUrl($variant),'width'=>$v['width'],'height'=>$v['height'],'srcset'=>implode(', ',$set),'alt'=>$alt];
    }
    public function attachmentUrl($original,int $id): string
    {
        $private=Cms::canManage();$owner=$this->owner($id);
        return $owner || $private?$this->url($id,'detail_1600',$owner,$private):'';
    }
    private static function variant($size): string
    {
        if(is_array($size))return max((int)($size[0]??0),(int)($size[1]??0))<=640?'card_640':'detail_1600';
        return ['thumbnail'=>'card_320','medium'=>'card_640','medium_large'=>'detail_960','large'=>'detail_960','full'=>'detail_1600'][$size]??(in_array($size,self::VARIANTS,true)?$size:'detail_1600');
    }
    public function downsize($original,int $id,$size)
    {
        $m=$this->manifest($id);if(!$m)return false;
        $name=self::variant($size);$v=$m['variants'][$name];$private=Cms::canManage();$owner=$this->owner($id);
        if(!$owner && !$private)return false;
        return [$this->url($id,$name,$owner,$private),$v['width'],$v['height'],true];
    }
    public function srcset($sources,array $size,string $src,$metadata,int $id)
    {
        $m=$this->manifest($id);if(!$m)return false;
        $private=Cms::canManage();$owner=$this->owner($id);
        if(!$owner && !$private)return false;
        $square=(bool)preg_match('~/card_(?:320|640)\.webp(?:[?&]|$)~',$src);$result=[];
        foreach($square?['card_320','card_640']:['detail_960','detail_1600']as$name){
            $v=$m['variants'][$name];$result[$v['width']]=['url'=>$this->url($id,$name,$owner,$private),'descriptor'=>'w','value'=>$v['width']];
        }
        return $result;
    }
    public function srcsetMeta($metadata,array $size,string $src,int $id)
    {
        if(!$this->manifest($id))return $metadata;
        $metadata=$this->metadata([], $id);
        // Core checks dirname + filename against src before accepting srcset.
        // Our routes have SHA segments, so only the derivative basename applies.
        $metadata['file']='detail_1600.webp';
        return $metadata;
    }
    private function nativeData(int $id,bool $private): array
    {
        $m=$this->manifest($id);if(!$m)return ['source_url'=>'','guid'=>['raw'=>'','rendered'=>''],'media_details'=>[],'mime_type'=>'image/webp','missing_image_sizes'=>[]];
        $owner=$this->owner($id);$md=$this->metadata([], $id);
        foreach(['thumbnail'=>'card_320','medium'=>'card_640','large'=>'detail_960','full'=>'detail_1600']as$size=>$name){
            $md['sizes'][$size]['source_url']=$owner || $private?$this->url($id,$name,$owner,$private):'';
            $md['sizes'][$size]['mime_type']='image/webp';unset($md['sizes'][$size]['mime-type']);
        }
        $url=$owner || $private?$this->url($id,'detail_1600',$owner,$private):'';
        return ['source_url'=>$url,'guid'=>['raw'=>$url,'rendered'=>$url],'media_details'=>$md,'mime_type'=>'image/webp','missing_image_sizes'=>[]];
    }
    public function restAttachment($response,$post,$request)
    {
        $private=Cms::canManage() && $this->nonceValid($request);
        $response->set_data(array_replace($response->get_data(),$this->nativeData((int)$post->ID,$private)));
        return $response;
    }
    public function jsAttachment($data,$post,$meta): array
    {
        $native=$this->nativeData((int)$post->ID,Cms::canManage());$md=$native['media_details'];$sizes=[];
        foreach($md['sizes']??[]as$name=>$v)$sizes[$name]=['url'=>$v['source_url'],'width'=>$v['width'],'height'=>$v['height'],'orientation'=>$v['width']>$v['height']?'landscape':'portrait'];
        return array_replace($data,['url'=>$native['source_url'],'sizes'=>$sizes,'width'=>$md['width']??0,'height'=>$md['height']??0,'mime'=>'image/webp','type'=>'image','subtype'=>'webp','filesizeInBytes'=>$md['filesize']??0]);
    }
    public function stripSavedNonces(array $data): array
    {
        foreach(['post_content','post_excerpt']as$key)if(isset($data[$key])){
            // Core stores image URLs in both serialized block attrs and HTML.
            $data[$key]=preg_replace_callback('~(\?|&amp;|&#0?38;|&|\\\\u0026)_wpnonce=[A-Za-z0-9%_-]+(?:(\?|&amp;|&#0?38;|&|\\\\u0026))?~',static function($m){
                return $m[1]==='?'?(!empty($m[2])?'?':''):($m[2]??'');
            },$data[$key]);
        }
        return $data;
    }
    /** For the authenticated context=edit CPT REST response only. The caller
     * verifies its REST nonce; wp_insert_post_data removes transient tokens on
     * every save. Use raw URLs here because serialized block attrs are JSON.
     */
    public static function editorContent(string $raw,int $postId): string
    {
        $self=new self();$post=get_post($postId);
        if(!Cms::canManage() || !current_user_can('edit_post',$postId))return $raw;
        $raw=$self->stripSavedNonces(['post_content'=>$raw])['post_content'];
        return preg_replace_callback('~(?:https?://[^\s"<>]+)?/(?:wp-json/|\?rest_route=/)weact/v1/cms-media/(?:0|[1-9][0-9]*)/([1-9][0-9]*)/[0-9a-f-]{36}/v[1-9][0-9]*/[0-9a-f]{64}/(card_320|card_640|detail_960|detail_1600)\.webp(?:[?&][^\s"<>]*)?~',function($match)use($self,$post,$postId){
            $id=(int)$match[1];return $self->uses($post,$id,true) || current_user_can('edit_post',$id)?$self->url($id,$match[2],$postId,true):'';
        },$raw);
    }
    /** Bind saved media URLs to their actual rendered CPT owner. Nonces exist
     * only in this returned HTML, never in stored block attributes/markup.
     */
    public static function renderBody(string $html,int $postId,bool $preview=false): string
    {
        $self=new self();$post=get_post($postId);
        $private=($preview || !Cms::isPublicPost($post)) && Cms::canManage() && current_user_can('edit_post',$postId);
        $html=$self->stripSavedNonces(['post_content'=>$html])['post_content'];
        $html=preg_replace_callback('~(?:https?://[^\s"<>]+)?/(?:wp-json/|\?rest_route=/)weact/v1/cms-media/(?:0|[1-9][0-9]*)/([1-9][0-9]*)/[0-9a-f-]{36}/v[1-9][0-9]*/[0-9a-f]{64}/(card_320|card_640|detail_960|detail_1600)\.webp(?:[?&][^\s"<>]*)?~',function($match)use($self,$post,$postId,$private){
            $id=(int)$match[1];
            if(!$self->uses($post,$id,$private) && !($private && current_user_can('edit_post',$id)))return '';
            if(!Cms::isPublicPost($post) && !$private)return '';
            return esc_url($self->url($id,$match[2],$postId,$private));
        },$html);
        if(class_exists('WP_HTML_Tag_Processor')){
            $tags=new \WP_HTML_Tag_Processor($html);
            while($tags->next_tag('IMG')){
                $src=$tags->get_attribute('src');
                if(!is_string($src) || !preg_match('~/weact/v1/cms-media/[0-9]+/([1-9][0-9]*)/[0-9a-f-]{36}/v[1-9][0-9]*/[0-9a-f]{64}/(card_320|card_640|detail_960|detail_1600)\.webp~',$src,$match))continue;
                $id=(int)$match[1];$m=$self->manifest($id);
                if(!$m || (!$self->uses($post,$id,$private) && !($private && current_user_can('edit_post',$id))) || (!Cms::isPublicPost($post) && !$private))continue;
                $intrinsic=$m['variants'][$match[2]];
                $tags->set_attribute('width',$intrinsic['width']);$tags->set_attribute('height',$intrinsic['height']);
                $variants=str_starts_with($match[2],'card_')?['card_320','card_640']:['detail_960','detail_1600'];$set=[];
                foreach($variants as$name){$v=$m['variants'][$name];$set[$v['width']]=$self->url($id,$name,$postId,$private).' '.$v['width'].'w';}
                if(count($set)>1){$tags->set_attribute('srcset',implode(', ',$set));$tags->set_attribute('sizes','(max-width: 960px) 100vw, 960px');}
                else{$tags->remove_attribute('srcset');$tags->remove_attribute('sizes');}
            }
            $html=$tags->get_updated_html();
        }
        return $html;
    }
    private function nonceValid($request): bool
    {
        $nonce=$request->get_header('x_wp_nonce')?:$request->get_param('_wpnonce');
        return is_string($nonce) && $nonce!=='' && (bool)wp_verify_nonce($nonce,'wp_rest');
    }
    private function allowed(int $id,int $owner,bool $private): bool
    {
        $attachment=get_post($id);if(!$attachment || $attachment->post_type!=='attachment' || $attachment->post_status==='trash')return false;
        if($private){
            if(!Cms::canManage() || !current_user_can('edit_post',$id))return false;
            $post=$owner?get_post($owner):null;
            return $owner===0 || ($post && in_array($post->post_type,Cms::TYPES,true) && current_user_can('edit_post',$owner));
        }
        return $owner>0 && Cms::isPublicPost(get_post($owner)) && $this->uses(get_post($owner),$id);
    }
    private function fresh(int $id,int $owner): void
    {
        if($id){clean_post_cache($id);wp_cache_delete($id,'post_meta');}
        if($owner){clean_post_cache($owner);wp_cache_delete($owner,'post_meta');}
    }
    private function publicRows(string $sql,int &$remaining): array
    {
        global $wpdb;$wpdb->last_error='';$rows=$wpdb->get_results($sql,ARRAY_A);
        if(!is_array($rows)||$wpdb->last_error!=='')throw new \DomainException('Public media unavailable');
        foreach($rows as$row)foreach($row as$value){if($value!==null&&!is_string($value)&&!is_int($value))throw new \DomainException();$remaining-=strlen((string)$value);if($remaining<0)throw new \DomainException();}return$rows;
    }
    private function publicPost(int $id,bool $owner,int &$remaining): array
    {
        global $wpdb;$prefix=$wpdb->prefix;if(!preg_match('/^[a-zA-Z0-9_]+$/D',$prefix))throw new \DomainException();
        $names=$owner?['ID','post_type','post_status','post_password','post_author','post_date','post_date_gmt','post_modified_gmt','post_name','post_title','post_excerpt','post_content']:['ID','post_type','post_status','post_parent','post_author','post_mime_type'];
        $caps=$owner?['post_title'=>1200,'post_excerpt'=>65536,'post_content'=>1048576]:[];
        $bytes='1+'.implode('+',array_map(static fn($name)=>"OCTET_LENGTH(COALESCE($name,''))",$names));$tests=["($bytes)>$remaining"];foreach($caps as$key=>$cap)$tests[]="OCTET_LENGTH(COALESCE($key,''))>$cap";$over='('.implode(' OR ',$tests).')';$columns=[];foreach($names as$name)$columns[]="CASE WHEN $over THEN NULL ELSE $name END $name";
        $tag=$owner?'public_media_owner':'public_media_attachment';$sql="SELECT /* $tag */ ".implode(',',$columns).",$over row_oversized FROM {$prefix}posts WHERE ID=%d LIMIT 2";
        $rows=$this->publicRows($wpdb->prepare($sql,$id),$remaining);if(count($rows)!==1)throw new \DomainException();$row=$rows[0];
        if(count($row)!==count($names)+1||array_diff(array_keys($row),[...$names,'row_oversized'])||!in_array($row['row_oversized']??null,[0,'0'],true)||(string)($row['ID']??'')!==(string)$id)throw new \DomainException();
        if($owner){foreach($caps as$key=>$cap)if(!is_string($row[$key]??null)||strlen($row[$key])>$cap||!preg_match('//u',$row[$key]))throw new \DomainException();}
        elseif(($row['post_type']??null)!=='attachment'||($row['post_status']??null)==='trash')throw new \DomainException();return$row;
    }
    /** The aggregate/count checks apply before LONGTEXT crosses the SQL boundary. */
    private function publicMeta(int $id,int $owner,int &$remaining): array
    {
        global $wpdb;$table=$wpdb->prefix.'postmeta';$keys="'_thumbnail_id','_weact_cms_media','_weact_cms_media_fenced','_wp_attached_file','_wp_attachment_image_alt'";
        $where="post_id IN ($id,$owner) AND meta_key IN ($keys) AND BINARY meta_key IN ($keys)";$limit=min(655360,$remaining);
        $safe="bounds.row_count<=10 AND bounds.total_bytes<=$limit AND per.key_count=1 AND OCTET_LENGTH(m.meta_value)<=CASE WHEN BINARY m.meta_key='_wp_attachment_image_alt' THEN 8192 ELSE 65536 END";
        $sql="SELECT /* public_media_metadata */ CASE WHEN $safe THEN m.post_id ELSE NULL END post_id,CASE WHEN $safe THEN m.meta_id ELSE NULL END meta_id,CASE WHEN $safe THEN m.meta_key ELSE NULL END meta_key,CASE WHEN $safe THEN m.meta_value ELSE NULL END meta_value,NOT ($safe) meta_oversized FROM $table m JOIN (SELECT post_id,BINARY meta_key meta_key,COUNT(*) key_count FROM $table WHERE $where GROUP BY post_id,BINARY meta_key) per ON per.post_id=m.post_id AND BINARY per.meta_key=BINARY m.meta_key CROSS JOIN (SELECT COUNT(*) row_count,COALESCE(SUM(OCTET_LENGTH(meta_key)+OCTET_LENGTH(meta_value)+OCTET_LENGTH(post_id)+OCTET_LENGTH(meta_id)+1),0) total_bytes FROM $table WHERE $where) bounds WHERE m.post_id IN ($id,$owner) AND m.meta_key IN ($keys) AND BINARY m.meta_key IN ($keys) ORDER BY m.meta_id LIMIT 11";
        $rows=$this->publicRows($sql,$remaining);if(count($rows)>10)throw new \DomainException();$seen=[];$last=0;
        foreach($rows as$row){if(count($row)!==5||array_diff(array_keys($row),['post_id','meta_id','meta_key','meta_value','meta_oversized'])||!in_array($row['meta_oversized']??null,[0,'0'],true))throw new \DomainException();$post=$row['post_id'];$key=$row['meta_key'];$value=$row['meta_value'];$metaId=$row['meta_id'];
            if(!in_array((string)$post,[(string)$id,(string)$owner],true)||!is_string($key)||!in_array($key,['_thumbnail_id',self::META,self::FENCE,'_wp_attached_file','_wp_attachment_image_alt'],true)||isset($seen[$post][$key])||!is_string($value)||strlen($value)>($key==='_wp_attachment_image_alt'?8192:65536)||!preg_match('//u',$value)||(!is_string($metaId)&&!is_int($metaId))||!preg_match('/^[1-9][0-9]*$/D',(string)$metaId)||strlen((string)$metaId)>strlen((string)PHP_INT_MAX)||strlen((string)$metaId)===strlen((string)PHP_INT_MAX)&&strcmp((string)$metaId,(string)PHP_INT_MAX)>0||(int)$metaId<=$last)throw new \DomainException();$last=(int)$metaId;$seen[$post][$key]=$value;
        }return$rows;
    }
    private function publicMetaValue(?string $raw)
    {
        if($raw===null)return'';if($raw==='N;'||preg_match('/^[abisOdC]:/',$raw)){
            $value=@unserialize($raw,['allowed_classes'=>false,'max_depth'=>32]);if($value===false&&$raw!=='b:0;')throw new \DomainException();
            // PHP serialized references can cycle without exceeding unserialize's max_depth.
            $walk=static function($v,int $depth=0)use(&$walk):void{if($depth>32||is_object($v)||is_resource($v))throw new \DomainException();if(is_array($v))foreach($v as$item)$walk($item,$depth+1);};$walk($value);return$value;
        }return$raw;
    }
    /** Request-local only; no post cache loads, storage work or metadata defaults. */
    private function publicSnapshot(int $id,int $owner): array
    {
        if($owner<1)throw new \DomainException();$remaining=4194304;$row=$this->publicPost($owner,true,$remaining);$asset=$this->publicPost($id,false,$remaining);$meta=$this->publicMeta($id,$owner,$remaining);$values=[];foreach($meta as$item)$values[$item['post_id']][$item['meta_key']]=$item['meta_value'];
        $post=new \WP_Post((object)array_replace($row,['ID'=>$owner,'filter'=>'raw']));$attachment=new \WP_Post((object)array_replace($asset,['ID'=>$id,'filter'=>'raw']));
        $reader=function($value,$postId,$key,$single)use($id,$owner,$values){if(!in_array((string)$postId,[(string)$id,(string)$owner],true)||!in_array($key,['_thumbnail_id',self::META,self::FENCE,'_wp_attached_file','_wp_attachment_image_alt'],true))throw new \DomainException();$raw=$values[$postId][$key]??null;$decoded=$this->publicMetaValue($raw);if($single)return[$decoded??''];return$raw===null?[]:[$decoded];};
        add_filter('get_post_metadata',$reader,PHP_INT_MAX,4);
        try{$m=$this->manifest($id,false,$attachment);if(!$m||!Cms::isPublicPost($post)||!$this->uses($post,$id,false,$attachment))throw new \DomainException();}
        finally{remove_filter('get_post_metadata',$reader,PHP_INT_MAX);}
        $afterMeta=$this->publicMeta($id,$owner,$remaining);$afterAsset=$this->publicPost($id,false,$remaining);$afterOwner=$this->publicPost($owner,true,$remaining);
        if(serialize($meta)!==serialize($afterMeta)||serialize($asset)!==serialize($afterAsset)||serialize($row)!==serialize($afterOwner))throw new \DomainException();
        return ['owner'=>$row,'attachment'=>$asset,'metadata'=>$meta,'manifest'=>$m];
    }
    private function publicServe(array $p,int $id,int $owner): \WP_REST_Response
    {
        $before=$this->publicSnapshot($id,$owner);$m=$before['manifest'];$variant=$p['variant']??'';$v=$m['variants'][$variant]??null;
        if(!$v||(string)$m['version']!==($p['version']??null)||$m['uuid']!==($p['uuid']??null)||$v['sha256']!==($p['sha']??null))throw new \DomainException();
        $bytes=(($this->storageFactory)())->get('derivatives',$v['key']);
        if(strlen($bytes)!==$v['bytes']||hash('sha256',$bytes)!==$v['sha256']||(new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes)!=='image/webp')throw new \DomainException();$info=@getimagesizefromstring($bytes);if(!$info||$info[0]!==$v['width']||$info[1]!==$v['height'])throw new \DomainException();
        $after=$this->publicSnapshot($id,$owner);if(serialize($before)!==serialize($after))throw new \DomainException();
        return new \WP_REST_Response($bytes,200,['Content-Type'=>'image/webp','Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff','Content-Length'=>(string)strlen($bytes)]);
    }
    /** Only saved owner references are listed; native global media inventory stays private. */
    public function libraryForBridge(array $query)
    {
        $invalid=static fn()=>new \WP_Error('INVALID_REQUEST','요청 형식을 확인해 주세요.',['status'=>400]);
        $missing=static fn()=>new \WP_Error('NOT_FOUND','자료를 찾을 수 없습니다.',['status'=>404]);
        $keys=['resource','id','page','perPage'];
        if(count($query)!==4 || array_diff(array_keys($query),$keys))return $invalid();
        foreach($keys as$key)if(!is_string($query[$key]??null))return $invalid();
        foreach(['id'=>9007199254740991,'page'=>100000,'perPage'=>50]as$key=>$maximum){
            $value=$query[$key];
            if(!preg_match('/^[1-9][0-9]{0,15}$/D',$value) || (string)(int)$value!==$value || (int)$value>$maximum)return $invalid();
        }
        if(!in_array($query['resource'],['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'],true))return $invalid();
        $owner=(int)$query['id'];$this->fresh(0,$owner);
        $post=CmsBridge::postFor($query['resource'],$owner);if($post instanceof \WP_Error)return $post;
        if($post->post_status==='trash')return $missing();
        $rows=$this->libraryRows($post,$query['resource']);
        // Metadata reads may cross a concurrent account, content or attachment policy change.
        $session=CmsBridge::refreshSession();if($session instanceof \WP_Error)return $session;
        $this->fresh(0,$owner);$post=CmsBridge::postFor($query['resource'],$owner);
        if($post instanceof \WP_Error)return $post;
        $verifiedBody=$post->post_content;$verifiedThumbnail=get_post_thumbnail_id($owner);
        if($post->post_status==='trash' || $this->libraryRows($post,$query['resource'])!==$rows)return $missing();
        // The second metadata scan can also be slow: close the actor/owner gate after it.
        $session=CmsBridge::refreshSession();if($session instanceof \WP_Error)return $session;
        $this->fresh(0,$owner);$post=CmsBridge::postFor($query['resource'],$owner);
        if($post instanceof \WP_Error)return $post;
        if($post->post_status==='trash' || $post->post_content!==$verifiedBody || get_post_thumbnail_id($owner)!==$verifiedThumbnail)return $missing();
        $page=(int)$query['page'];$perPage=(int)$query['perPage'];$total=count($rows);$offset=($page-1)*$perPage;
        return ['resource'=>$query['resource'],'id'=>'wp:'.$owner,'items'=>array_slice($rows,$offset,$perPage),
            'page'=>$page,'perPage'=>$perPage,'total'=>$total,'hasMore'=>$offset+$perPage<$total];
    }
    private function libraryRows(\WP_Post $post,string $resource): array
    {
        $ids=[];$add=static function($value)use(&$ids):void {
            $id=(int)$value;if($id<1)return;$ids[$id]=$id;
            if(count($ids)>1000)throw new \RuntimeException('Media reference capacity exceeded');
        };
        $add(get_post_thumbnail_id($post->ID));
        $walk=static function(array $blocks)use(&$walk,$add,$post):void {
            foreach($blocks as$block){
                $name=$block['blockName']??'';$attrs=$block['attrs']??[];
                if($name==='core/html' && class_exists(CmsEditorLinkCard::class)){
                    $thumbnail=CmsEditorLinkCard::thumbnail($block,$post);
                    if($thumbnail!==null)$add($thumbnail['id']);
                }
                if(in_array($name,['core/image','core/cover'],true))$add($attrs['id']??0);
                if($name==='core/media-text')$add($attrs['mediaId']??0);
                if($name==='core/gallery' && is_array($attrs['ids']??null))foreach($attrs['ids']as$id)$add($id);
                if(!empty($block['innerBlocks']))$walk($block['innerBlocks']);
            }
        };
        $walk(parse_blocks($post->post_content));$rows=[];
        foreach($ids as$id){$item=$this->libraryItem($post,$resource,$id);if($item!==null)$rows[]=$item;}
        return $rows;
    }
    /** Native featured reference only; detail performs the final actor/owner recheck. */
    public function featuredForBridge(\WP_Post $post,string $resource): ?array
    {
        $id=(int)get_post_thumbnail_id($post->ID);
        return $id>0?$this->libraryItem($post,$resource,$id):null;
    }
    private function libraryItem(\WP_Post $post,string $resource,int $id): ?array
    {
        $this->fresh($id,0);$item=$this->bridgeAsset($post,$resource,$id);$attachment=get_post($id);
        if(!$item || !$attachment)return null;
        $display=static function($text,int $limit):string {
            $text=preg_replace('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/','',wp_strip_all_tags(is_string($text)?$text:''));
            $utf16=mb_convert_encoding($text,'UTF-16LE','UTF-8');
            return mb_convert_encoding(mb_strcut($utf16,0,$limit*2,'UTF-16LE'),'UTF-8','UTF-16LE');
        };
        $item['alt']=$display(get_post_meta($id,'_wp_attachment_image_alt',true),2000);
        $item['caption']=$display($attachment->post_excerpt??'',4000);
        return $item;
    }
    /** Read-only bridge: saved references and resource view permission, never native edit permission. */
    public function readForBridge(array $query)
    {
        $invalid=static fn()=>new \WP_Error('INVALID_REQUEST','요청 형식을 확인해 주세요.',['status'=>400]);
        $missing=static fn()=>new \WP_Error('NOT_FOUND','자료를 찾을 수 없습니다.',['status'=>404]);
        $keys=['resource','id','attachment','uuid','version','sha','variant'];
        if(count($query)!==count($keys) || array_diff(array_keys($query),$keys))return $invalid();
        foreach($keys as$key)if(!is_string($query[$key]??null))return $invalid();
        foreach(['id','attachment','version']as$key){
            $value=$query[$key];
            if(!preg_match('/^[1-9][0-9]{0,15}$/D',$value) || (strlen($value)===16 && strcmp($value,'9007199254740991')>0))return $invalid();
        }
        if(!in_array($query['resource'],['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'],true)
            || !preg_match('/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/D',$query['uuid'])
            || !preg_match('/^[0-9a-f]{64}$/D',$query['sha']) || !in_array($query['variant'],self::VARIANTS,true))return $invalid();
        $id=(int)$query['attachment'];$owner=(int)$query['id'];
        $this->fresh($id,$owner);
        $post=CmsBridge::postFor($query['resource'],$owner);
        if($post instanceof \WP_Error)return $post;
        $m=$this->manifest($id);$v=$m['variants'][$query['variant']]??null;
        if($post->post_status==='trash' || !$m || !$v || (string)$m['version']!==$query['version']
            || $m['uuid']!==$query['uuid'] || $v['sha256']!==$query['sha'] || !$this->bridgeUses($post,$id,$query['resource']))return $missing();
        try {
            $bytes=(($this->storageFactory)())->get('derivatives',$v['key']);
            if(strlen($bytes)!==$v['bytes'] || hash('sha256',$bytes)!==$v['sha256']
                || (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes)!=='image/webp')return $missing();
            $info=@getimagesizefromstring($bytes);
            if(!$info || $info[0]!==$v['width'] || $info[1]!==$v['height'])return $missing();
        }catch(\Throwable $e){return new \WP_Error('SOURCE_UNAVAILABLE','자료를 불러올 수 없습니다.',['status'=>503]);}
        // Revalidate tokens, policy, canonical owner and attachment after storage latency.
        $session=CmsBridge::refreshSession();if($session instanceof \WP_Error)return $session;
        $this->fresh($id,$owner);$post=CmsBridge::postFor($query['resource'],$owner);
        if($post instanceof \WP_Error)return $post;
        if($post->post_status==='trash' || $this->manifest($id)!==$m || !$this->bridgeUses($post,$id,$query['resource']))return $missing();
        return new \WP_REST_Response($bytes,200,['Content-Type'=>'image/webp','Cache-Control'=>'private, no-store',
            'Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff','Content-Length'=>(string)strlen($bytes)]);
    }
    public function serve($request)
    {
        try{
            $p=$request->get_url_params();$id=(int)($p['attachment']??0);$owner=(int)($p['owner']??0);
            if($id<1 || $owner<0 || (string)$id!==($p['attachment']??null) || (string)$owner!==($p['owner']??null))throw new \DomainException();
            $private=$this->nonceValid($request) && Cms::canManage();
            if(!$private)return $this->publicServe($p,$id,$owner);
            $this->fresh($id,$owner);
            $m=$this->manifest($id);$variant=$p['variant']??'';$v=$m['variants'][$variant]??null;
            if(!$m || !$v || (string)$m['version']!==($p['version']??null) || $m['uuid']!==($p['uuid']??null) || $v['sha256']!==($p['sha']??null) || !$this->allowed($id,$owner,$private))throw new \DomainException();
            $bytes=(($this->storageFactory)())->get('derivatives',$v['key']);
            if(strlen($bytes)!==$v['bytes'] || hash('sha256',$bytes)!==$v['sha256'] || (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes)!=='image/webp')throw new \DomainException();
            $info=@getimagesizefromstring($bytes);
            if(!$info || $info[0]!==$v['width'] || $info[1]!==$v['height'])throw new \DomainException();
            // Fetch latency must not allow a revoked post/attachment to escape.
            $this->fresh($id,$owner);
            if($this->manifest($id)!==$m || !$this->allowed($id,$owner,$private))throw new \DomainException();
            return new \WP_REST_Response($bytes,200,['Content-Type'=>'image/webp','Cache-Control'=>'private, no-store','X-Content-Type-Options'=>'nosniff','Content-Length'=>(string)strlen($bytes)]);
        }catch(\Throwable $e){return new \WP_Error('weact_cms_media_unavailable','Image unavailable.',['status'=>404]);}
    }
}
