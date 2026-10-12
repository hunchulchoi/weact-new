<?php
declare(strict_types=1);
namespace Weact;
final class Storage
{
    private string $endpoint;
    private string $host;
    private string $access;
    private string $secret;
    private string $region;
    private array $buckets;
    private string $keyPrefix;
    private $retryDelay;
    public function __construct(?callable $retryDelay=null)
    {
        $this->retryDelay=$retryDelay??static function(int $microseconds):void {usleep($microseconds);};
        $this->endpoint=rtrim(getenv('WEACT_S3_ENDPOINT')?:'','/');
        $url=parse_url($this->endpoint);
        if (!$url || isset($url['user']) || isset($url['pass']) || isset($url['query']) || isset($url['fragment']) || !empty($url['path'])) { throw new \RuntimeException('Storage endpoint misconfigured'); }
        $stageEnvironment=wp_get_environment_type()==='staging';
        $stageHost=$stageEnvironment && ($url['host']??'')==='stage.devfor.link';
        // Only the deployed app opts into the existing stage Docker service.
        // Local development continues to use stage.devfor.link, with no local MinIO.
        $stageInternal=$stageEnvironment && getenv('WEACT_ALLOW_STAGE_INTERNAL_S3')==='1'
            && ($url['host']??'')==='minio' && ($url['port']??null)===9000;
        $stageScoped=$stageHost || $stageInternal;
        if($stageScoped && getenv('WEACT_DATA_SCOPE')!=='weact-new')throw new \DomainException('Stage application scope required');
        $stage=$stageScoped && getenv('WEACT_ALLOW_STAGE_HTTP')==='1';
        if (($url['scheme']??'')!=='https' && !(($url['scheme']??'')==='http' && $stage)) { throw new \RuntimeException('Storage requires HTTPS or explicit stage configuration'); }
        $this->keyPrefix=getenv('WEACT_S3_KEY_PREFIX')?:'';
        if($this->keyPrefix!=='' && (!preg_match('/^[a-z0-9][a-z0-9_\/-]{0,99}\/$/D',$this->keyPrefix) || in_array('..',explode('/',$this->keyPrefix),true)))throw new \DomainException('Unsafe storage namespace');
        if($stageScoped && $this->keyPrefix!=='weact-new/')throw new \DomainException('Stage storage namespace required');
        $this->host=$url['host'].(isset($url['port'])?':'.$url['port']:'');
        $this->access=getenv('WEACT_S3_ACCESS_KEY')?:''; $this->secret=getenv('WEACT_S3_SECRET_KEY')?:'';
        $this->region=getenv('WEACT_S3_REGION')?:'us-east-1';
        if ($this->access==='' || $this->secret==='') { throw new \RuntimeException('Storage credentials unavailable'); }
        foreach (['staging','originals','derivatives'] as $kind) {
            $bucket=getenv('WEACT_S3_BUCKET_'.strtoupper($kind))?:'';
            if (!preg_match('/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/D',$bucket)) { throw new \RuntimeException('Storage bucket misconfigured'); }
            $this->buckets[$kind]=$bucket;
        }
    }
    public function put(string $kind,string $key,string $bytes,string $mime): void { $this->request('PUT',$kind,$key,$bytes,['content-type'=>$mime]); }
    public function get(string $kind,string $key): string { return $this->request('GET',$kind,$key); }
    public function delete(string $kind,string $key): void { $this->request('DELETE',$kind,$key); }
    public function deleteMatching(string $kind,string $key,string $etag): void
    {
        if (!preg_match('/^(?:[0-9a-fA-F]{32}(?:-[1-9][0-9]{0,6})?|"[0-9a-fA-F]{32}(?:-[1-9][0-9]{0,6})?")$/D',$etag)) {
            throw new \DomainException('Invalid ETag');
        }
        try {
            $this->request('DELETE',$kind,$key,'',['if-match'=>'"'.trim($etag,'"').'"']);
        } catch (\RuntimeException $e) {
            if (str_ends_with($e->getMessage(),'412')) {
                throw new \DomainException('ETag mismatch');
            }
            throw $e;
        }
    }
    public function inventory(string $kind,string $prefix='',int $limit=100,?string $continuation=null): array
    {
        if (!isset($this->buckets[$kind])) { throw new \DomainException('Invalid storage kind'); }
        if ($limit<1 || $limit>100) { throw new \DomainException('Inventory limit must be 1 to 100'); }
        if (!preg_match('/^[a-zA-Z0-9_.\/-]{0,512}$/D',$prefix) || in_array('..',explode('/',$prefix),true) || str_starts_with($prefix,'/')) { throw new \DomainException('Invalid inventory prefix'); }
        if ($continuation!==null && (strlen($continuation)>2048 || !preg_match('/^[\x20-\x7E]+$/D',$continuation))) { throw new \DomainException('Invalid continuation token'); }
        $scope=$this->keyPrefix.$prefix;
        $query=['list-type'=>'2','prefix'=>$scope,'max-keys'=>(string)$limit];
        if ($continuation!==null && $continuation!=='') { $query['continuation-token']=$continuation; }
        $path='/'.$this->buckets[$kind].'/';
        $headers=SigV4::headers('GET',$this->host,$path,$this->region,$this->access,$this->secret,'',new \DateTimeImmutable(),[],$query);
        $result=wp_remote_request($this->endpoint.$path.'?'.SigV4::canonicalQuery($query),['method'=>'GET','headers'=>$headers,
            'timeout'=>30,'redirection'=>0,'httpversion'=>'1.1','limit_response_size'=>1048577,'decompress'=>false]);
        if (is_wp_error($result)) { throw new \RuntimeException('Storage transport failed'); }
        $status=wp_remote_retrieve_response_code($result);
        if ($status<200 || $status>=300) { throw new \RuntimeException('Storage request failed: '.$status); }
        return self::parseListXml(wp_remote_retrieve_body($result),$scope,$this->keyPrefix);
    }
    public static function parseListXml(string $xml,string $requiredPrefix,string $keyPrefix=''): array
    {
        if (strlen($xml)>1048576) { throw new \DomainException('Listing response too large'); }
        if (preg_match('/<!DOCTYPE|<!ENTITY/i',$xml)) { throw new \DomainException('Forbidden XML construct'); }
        $xml=preg_replace('/\sxmlns="[^"]*"/','',$xml,1);
        $prev=libxml_use_internal_errors(true);
        try { $doc=simplexml_load_string($xml,'SimpleXMLElement',LIBXML_NONET|LIBXML_NOCDATA); }
        finally { libxml_clear_errors(); libxml_use_internal_errors($prev); }
        if (!$doc || $doc->getName()!=='ListBucketResult') { throw new \RuntimeException('Malformed listing response'); }
        $truncatedRaw=(string)$doc->IsTruncated;
        if ($truncatedRaw!=='true' && $truncatedRaw!=='false') { throw new \RuntimeException('Listing truncated flag malformed'); }
        $truncated=$truncatedRaw==='true';
        $token=isset($doc->NextContinuationToken)?(string)$doc->NextContinuationToken:null;
        if ($truncated && ($token===null || $token==='')) { throw new \RuntimeException('Truncated listing missing continuation token'); }
        if ($token!==null && (strlen($token)>2048 || !preg_match('/^[\x20-\x7E]+$/D',$token))) { throw new \RuntimeException('Invalid continuation token'); }
        $items=[];$seen=[];
        foreach ($doc->Contents as $entry) {
            $key=(string)$entry->Key;
            if (!str_starts_with($key,$requiredPrefix)) { throw new \RuntimeException('Listing scope escape'); }
            if (isset($seen[$key])) { throw new \RuntimeException('Duplicate listing key'); }
            $seen[$key]=true;
            $last=(string)$entry->LastModified;
            self::lastModifiedEpoch($last);
            $size=(string)$entry->Size;
            if (!preg_match('/^[0-9]{1,19}$/D',$size) || (strlen($size)===19 && strcmp($size,(string)PHP_INT_MAX)>0)) { throw new \RuntimeException('Invalid object size'); }
            $items[]=['key'=>substr($key,strlen($keyPrefix)),
                'last_modified'=>$last,'size'=>(int)$size,
                'etag'=>trim((string)$entry->ETag,'"')];
        }
        return ['items'=>$items,'truncated'=>$truncated,'next_token'=>$token];
    }
    public static function lastModifiedEpoch(string $value): int
    {
        if(!preg_match('/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/D',$value,$match))throw new \RuntimeException('Invalid LastModified');
        $normalized=$match[1].'.'.str_pad($match[2]??'',6,'0').'Z';
        $date=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s.u\Z',$normalized,new \DateTimeZone('UTC'));
        $errors=\DateTimeImmutable::getLastErrors();
        if(!$date || ($errors && ($errors['warning_count'] || $errors['error_count'])) || $date->format('Y-m-d\TH:i:s.u\Z')!==$normalized)throw new \RuntimeException('Invalid LastModified');
        return $date->getTimestamp();
    }
    private function request(string $method,string $kind,string $key,string $body='',array $extra=[]): string
    {
        if (!isset($this->buckets[$kind]) || !preg_match('/^[a-zA-Z0-9_.\/-]{1,512}$/D',$key) || in_array('..',explode('/',$key),true) || str_starts_with($key,'/')) { throw new \DomainException('Invalid object key'); }
        $path='/'.$this->buckets[$kind].'/'.implode('/',array_map('rawurlencode',explode('/',$this->keyPrefix.$key)));
        // Object operations are idempotent: retries retain the exact key, payload
        // and conditional headers. Sign anew; never repeat definitive authorization,
        // precondition, redirect or integrity failures.
        for($attempt=0;$attempt<3;$attempt++){
            $headers=SigV4::headers($method,$this->host,$path,$this->region,$this->access,$this->secret,$body,new \DateTimeImmutable(),$extra);
            $result=wp_remote_request($this->endpoint.$path,['method'=>$method,'headers'=>$headers,'body'=>$body,
                'timeout'=>30,'redirection'=>0,'httpversion'=>'1.1','limit_response_size'=>ImageProcessor::LIMIT+1,'decompress'=>false]);
            if(is_wp_error($result)){
                if($attempt<2){($this->retryDelay)($attempt===0?100000:300000);continue;}
                throw new \RuntimeException('Storage transport failed');
            }
            $bytes=wp_remote_retrieve_body($result);
            if(strlen($bytes)>ImageProcessor::LIMIT)throw new \RuntimeException('Storage response too large');
            $status=wp_remote_retrieve_response_code($result);
            if(in_array($status,[429,502,503,504],true) && $attempt<2){($this->retryDelay)($attempt===0?100000:300000);continue;}
            if($status<200 || $status>=300)throw new \RuntimeException('Storage request failed: '.$status);
            return $bytes;
        }
        throw new \RuntimeException('Storage transport failed');
    }
}
