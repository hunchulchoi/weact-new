<?php
declare(strict_types=1);
namespace Weact;
/** Fixed remote analyzer; callers cannot select a URL or OpenSearch operation. */
final class Nori
{
    private string $endpoint;private $transport;private array $memo=[];
    public function __construct(string $endpoint,?callable $transport=null)
    {
        $url=parse_url($endpoint);
        if(!is_array($url) || !in_array($url['scheme']??null,['http','https'],true) || empty($url['host'])
            || isset($url['user']) || isset($url['pass']) || isset($url['query']) || isset($url['fragment'])
            || !in_array($url['path']??'',['','/'],true) || preg_match('/[\x00-\x20\x7f]/',$endpoint))throw new \DomainException('Invalid search endpoint');
        if($transport===null && $url['scheme']==='http'
            && (!function_exists('wp_get_environment_type') || wp_get_environment_type()!=='staging'
                || getenv('WEACT_ALLOW_STAGE_HTTP')!=='1'))throw new \DomainException('Search endpoint requires HTTPS');
        $this->endpoint=rtrim($endpoint,'/');$this->transport=$transport??function(array $body):array{
            $response=wp_remote_post($this->endpoint.'/_analyze',['timeout'=>3,'redirection'=>0,'limit_response_size'=>2097153,
                'headers'=>['Content-Type'=>'application/json'],'body'=>wp_json_encode($body),'sslverify'=>true]);
            if(is_wp_error($response) || wp_remote_retrieve_response_code($response)!==200)throw new \RuntimeException('Search analyzer unavailable');
            $raw=wp_remote_retrieve_body($response);if(strlen($raw)>2097152)throw new \RuntimeException('Search analyzer unavailable');
            try{$data=json_decode($raw,true,32,JSON_THROW_ON_ERROR);}catch(\Throwable $e){throw new \RuntimeException('Search analyzer unavailable');}
            if(!is_array($data))throw new \RuntimeException('Search analyzer unavailable');return $data;
        };
    }
    public function tokens(string $text): array
    {
        if(strlen($text)>32768 || !mb_check_encoding($text,'UTF-8') || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$text))throw new \DomainException('Search analyzer input limit');
        if(trim($text)==='')return [];$key=hash('sha256',$text);if(isset($this->memo[$key]))return $this->memo[$key];
        $data=($this->transport)(['tokenizer'=>['type'=>'nori_tokenizer','decompound_mode'=>'discard'],
            'filter'=>['lowercase','nori_part_of_speech','nori_readingform'],'text'=>$text]);
        if(!is_array($data) || array_key_exists('error',$data) || !is_array($data['tokens']??null) || !array_is_list($data['tokens']) || count($data['tokens'])>12000)throw new \RuntimeException('Search analyzer unavailable');
        $tokens=[];foreach($data['tokens']as$row){$token=$row['token']??null;
            if(!is_string($token) || !mb_check_encoding($token,'UTF-8') || strlen($token)>320 || preg_match('/[\x00-\x20\x7f]/',$token))throw new \RuntimeException('Search analyzer unavailable');
            if(mb_strlen($token)>=2)$tokens[]=$token;
        }
        if(count($this->memo)>=256)$this->memo=[];return $this->memo[$key]=$tokens;
    }
}
