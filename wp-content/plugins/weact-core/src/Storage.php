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
    public function __construct()
    {
        $this->endpoint=rtrim(getenv('WEACT_S3_ENDPOINT')?:'','/');
        $url=parse_url($this->endpoint);
        if (!$url || isset($url['user']) || isset($url['pass']) || isset($url['query']) || isset($url['fragment']) || !empty($url['path'])) { throw new \RuntimeException('Storage endpoint misconfigured'); }
        $local=wp_get_environment_type()==='local' && in_array($url['host']??'',['minio','localhost','127.0.0.1'],true);
        if (($url['scheme']??'')!=='https' && !(($url['scheme']??'')==='http' && $local)) { throw new \RuntimeException('Storage requires HTTPS'); }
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
    private function request(string $method,string $kind,string $key,string $body='',array $extra=[]): string
    {
        if (!isset($this->buckets[$kind]) || !preg_match('/^[a-zA-Z0-9_.\/-]{1,512}$/D',$key) || in_array('..',explode('/',$key),true) || str_starts_with($key,'/')) { throw new \DomainException('Invalid object key'); }
        $path='/'.$this->buckets[$kind].'/'.implode('/',array_map('rawurlencode',explode('/',$key)));
        $headers=SigV4::headers($method,$this->host,$path,$this->region,$this->access,$this->secret,$body,new \DateTimeImmutable(),$extra);
        $result=wp_remote_request($this->endpoint.$path,['method'=>$method,'headers'=>$headers,'body'=>$body,
            'timeout'=>30,'redirection'=>0,'httpversion'=>'1.1','limit_response_size'=>ImageProcessor::LIMIT+1,'decompress'=>false]);
        if (is_wp_error($result)) { throw new \RuntimeException('Storage transport failed'); }
        $status=wp_remote_retrieve_response_code($result);
        if ($status<200 || $status>=300) { throw new \RuntimeException('Storage request failed: '.$status); }
        $bytes=wp_remote_retrieve_body($result);
        if (strlen($bytes)>ImageProcessor::LIMIT) { throw new \RuntimeException('Storage response too large'); }
        return $bytes;
    }
}
