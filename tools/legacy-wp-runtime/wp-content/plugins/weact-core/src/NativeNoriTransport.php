<?php
declare(strict_types=1);
namespace Weact;

/** Fixed analyzer POST transport for trusted server configuration only.
 * The private wire seam receives cURL options and must deliver bytes through
 * WRITEFUNCTION. It is not a request-controlled URL or network policy bypass.
 */
final class NativeNoriTransport
{
    private const CAP=2097152;
    private string $url;
    private int $protocol;
    private \Closure $wire;
    public function __construct(string $trustedOrigin,?callable $trustedWire=null,bool $allowStageInternalHttp=false)
    {
        if(!extension_loaded('curl'))self::fail();
        if($allowStageInternalHttp&&$trustedOrigin==='http://opensearch-nori:9200')$this->protocol=CURLPROTO_HTTP;
        else{
            $parts=parse_url($trustedOrigin);
            if(!is_array($parts)||array_diff(array_keys($parts),['scheme','host','port'])||($parts['scheme']??null)!=='https'
                ||!is_string($parts['host']??null)||!self::host($parts['host'])
                ||isset($parts['port'])&&($parts['port']<1||$parts['port']>65535||$parts['port']===443)
                ||$trustedOrigin!=='https://'.$parts['host'].(isset($parts['port'])?':'.$parts['port']:''))self::fail();
            $this->protocol=CURLPROTO_HTTPS;
        }
        $this->url=$trustedOrigin.'/_analyze';
        $this->wire=$trustedWire===null?\Closure::fromCallable([self::class,'curl']):\Closure::fromCallable($trustedWire);
    }
    private static function fail():never{throw new \RuntimeException('Search analyzer unavailable');}
    private static function host(string $host):bool{
        if($host===''||strlen($host)>253||strtolower($host)!==$host)return false;
        if($host[0]==='['){$plain=substr($host,1,-1);$packed=@inet_pton($plain);return str_ends_with($host,']')&&$packed!==false&&strlen($packed)===16&&@inet_ntop($packed)===$plain;}
        if(filter_var($host,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4)!==false)return true;
        if(!preg_match('/[a-z]/',$host))return false;
        foreach(explode('.',$host)as$label)if(!preg_match('/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/D',$label))return false;return true;
    }
    private static function input(array $body):string{
        if(array_keys($body)!==['tokenizer','filter','text']||$body['tokenizer']!==['type'=>'nori_tokenizer','decompound_mode'=>'discard']
            ||$body['filter']!==['lowercase','nori_part_of_speech','nori_readingform']||!is_string($body['text'])
            ||strlen($body['text'])>32768||!mb_check_encoding($body['text'],'UTF-8')||preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$body['text']))self::fail();
        try{return json_encode($body,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);}catch(\Throwable $error){self::fail();}
    }
    private static function curl(string $url,array $options):array{
        $handle=null;
        try{
            $handle=curl_init($url);if($handle===false||!curl_setopt_array($handle,$options)||curl_exec($handle)!==true||curl_errno($handle)!==0)self::fail();
            return['status'=>curl_getinfo($handle,CURLINFO_RESPONSE_CODE),'contentType'=>curl_getinfo($handle,CURLINFO_CONTENT_TYPE)];
        }catch(\Throwable $error){self::fail();}
        finally{if($handle instanceof \CurlHandle)curl_close($handle);}
    }
    private static function decode(string $raw):array{
        if(!mb_check_encoding($raw,'UTF-8'))self::fail();
        try{$object=json_decode($raw,false,32,JSON_THROW_ON_ERROR);}catch(\Throwable $error){self::fail();}
        if(!$object instanceof \stdClass||!is_array($object->tokens??null)||count($object->tokens)>12000)self::fail();
        unset($object); // Do not retain both decoded representations at once.
        try{$data=json_decode($raw,true,32,JSON_THROW_ON_ERROR);}catch(\Throwable $error){self::fail();}
        if(!is_array($data)||array_key_exists('error',$data)||!is_array($data['tokens']??null)||!array_is_list($data['tokens'])||count($data['tokens'])>12000)self::fail();
        // Scan complete string tokens, never restart inside an escaped value.
        // json_decode above owns syntax/depth; decoded duplicate object names
        // must still be rejected rather than silently selecting the last one.
        $stack=[];$length=strlen($raw);
        for($i=0;$i<$length;$i++){
            $char=$raw[$i];
            if($char==='{'||$char==='[')$stack[]=['object'=>$char==='{','keys'=>[]];
            elseif($char==='}'||$char===']')array_pop($stack);
            elseif($char==='"'){
                if(!preg_match('/\G"(?:[^"\\\\\x00-\x1f]|\\\\(?:["\\\\\/bfnrt]|u[0-9a-fA-F]{4}))*"/',$raw,$matches,0,$i))self::fail();
                $end=$i+strlen($matches[0]);$next=$end;while($next<$length&&str_contains(" \t\r\n",$raw[$next]))$next++;
                if($next<$length&&$raw[$next]===':'){
                    $key=json_decode($matches[0],true,32,JSON_THROW_ON_ERROR);$top=count($stack)-1;
                    if($top<0||!$stack[$top]['object']||isset($stack[$top]['keys'][$key]))self::fail();$stack[$top]['keys'][$key]=true;
                }$i=$end-1;
            }
        }
        foreach($data['tokens']as$row){$token=is_array($row)?($row['token']??null):null;
            if(!is_string($token)||!mb_check_encoding($token,'UTF-8')||strlen($token)>320||preg_match('/[\x00-\x20\x7f]/',$token))self::fail();
        }return$data;
    }
    public function __invoke(array $body):array{
        $deadline=hrtime(true)+3000000000;$raw='';$refused=false;$headerBytes=0;
        try{
            $payload=self::input($body);
            $remaining=(int)ceil(($deadline-hrtime(true))/1000000);if($remaining<1)self::fail();$timeout=min(3000,$remaining);
            $options=[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>$payload,CURLOPT_HTTPHEADER=>['Content-Type: application/json','Accept: application/json','Expect:'],
                CURLOPT_FOLLOWLOCATION=>false,CURLOPT_MAXREDIRS=>0,CURLOPT_PROTOCOLS=>$this->protocol,CURLOPT_REDIR_PROTOCOLS=>$this->protocol,
                CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_TIMEOUT_MS=>$timeout,CURLOPT_CONNECTTIMEOUT_MS=>$timeout,
                CURLOPT_NOSIGNAL=>true,CURLOPT_RETURNTRANSFER=>false,CURLOPT_HEADER=>false,CURLOPT_ACCEPT_ENCODING=>'identity',CURLOPT_HTTP_CONTENT_DECODING=>false,
                CURLOPT_WRITEFUNCTION=>static function($handle,string $chunk)use(&$raw,&$refused,$deadline):int{
                    $length=strlen($chunk);if($refused||hrtime(true)>=$deadline||strlen($raw)+$length>self::CAP){$refused=true;return 0;}$raw.=$chunk;return$length;
                },CURLOPT_HEADERFUNCTION=>static function($handle,string $header)use(&$headerBytes,&$refused,$deadline):int{
                    $length=strlen($header);$headerBytes+=$length;if($refused||hrtime(true)>=$deadline||$headerBytes>16384){$refused=true;return 0;}return$length;
                }];
            $receipt=($this->wire)($this->url,$options);
            if($refused||hrtime(true)>=$deadline||!is_array($receipt)||array_keys($receipt)!==['status','contentType']||$receipt['status']!==200
                ||!is_string($receipt['contentType'])||!preg_match('/^application\/json(?:[ \t]*;[ \t]*charset=utf-8)?$/iD',$receipt['contentType'])||$raw==='')self::fail();
            $result=self::decode($raw);if(hrtime(true)>=$deadline)self::fail();return$result;
        }catch(\Throwable $error){self::fail();}
    }
    public function __serialize():array{self::fail();}
    public function __debugInfo():array{return[];}
}
