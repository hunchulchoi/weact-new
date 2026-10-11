<?php
declare(strict_types=1);

/** Fixed private Next fixture client. No WordPress bootstrap or provisioning. */
final class NextCmsPrivateDraftHttp
{
    private const ENTRY='/workspace/scripts/fixtures/next-cms-private-draft-http.php';
    private const ERROR='Private CMS draft HTTP refused';
    private const UUID='/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/D';
    private const RUN='/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/D';
    private const VERSION='/^sha256:[a-f0-9]{64}$/D';
    private const RESOURCE='stories.rescue';
    private const MAX=65536;
    private const PHASES=['entry','context','workspace','items','root-detail','create','created-items','created-detail','save','reopen','preview'];
    private const REASONS=['context','transport','status','headers','json','dto','deadline'];
    private static string $phase='entry',$reason='context';
    private static ?int $status=null;
    private static int $requestNumber=0;
    private static function reset(string $phase):void{self::$phase=$phase;self::$reason='context';self::$status=null;self::$requestNumber=0;}
    /** Fixed failure metadata only; never a request, response body or acceptance. */
    public static function failure():array{
        $base=['result'=>'FAIL','code'=>'SOURCE_UNAVAILABLE','actualHttpAcceptance'=>false,'cleanupVerified'=>false];
        if(getenv('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS')!=='1')return$base;
        if(!in_array(self::$phase,self::PHASES,true)||!in_array(self::$reason,self::REASONS,true)
            ||(self::$status!==null&&(self::$status<100||self::$status>599)))return$base;
        return$base+['diagnostic'=>['phase'=>self::$phase,'reason'=>self::$reason,'status'=>self::$status]];
    }
    private const SUMMARY=['id','source','sourceId','publicId','resource','title','status','category','author','createdAt','modifiedAt','publishedAt','publicUrl','version','operations'];
    private static function demand(bool $ok):void{if(!$ok)throw new RuntimeException(self::ERROR);}
    private static function keys(array $row,array $expected):void{$actual=array_keys($row);sort($actual);sort($expected);self::demand($actual===$expected);}
    private static function positive($v):int{self::demand(is_int($v)&&$v>0&&$v<=9007199254740991);return$v;}
    private static function text($v,int $max):string{self::demand(is_string($v)&&strlen($v)<=$max&&preg_match('//u',$v)===1&&!preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/',$v));return$v;}
    private static function uuid($v,bool $run=false):string{self::demand(is_string($v)&&preg_match($run?self::RUN:self::UUID,$v)===1);return$v;}
    private static function version($v):string{self::demand(is_string($v)&&preg_match(self::VERSION,$v)===1);return$v;}
    private static function date($v):void{if($v===null)return;self::demand(is_string($v)&&preg_match('/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/D',$v)===1&&(int)substr($v,0,4)>0);$d=DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z',$v,new DateTimeZone('UTC'));self::demand($d!==false&&$d->format('Y-m-d\TH:i:s\Z')===$v);}
    private static function context(array $c):array{
        self::keys($c,['run','origin','publicOrigin','cookieName','cookieValue','actorId','rootId','publicId','expiresAt']);$run=self::uuid($c['run'],true);
        self::demand($c['origin']==='http://weact-cms-fixture-'.$run.'-next:3000'&&$c['publicOrigin']==='https://weact-new.devfor.link');
        self::positive($c['actorId']);self::positive($c['rootId']);self::uuid($c['publicId']);self::positive($c['expiresAt']);self::demand($c['expiresAt']>time()&&$c['expiresAt']<=time()+1800);
        self::demand(is_string($c['cookieName'])&&preg_match('/^wordpress_logged_in_[a-f0-9]{32}$/D',$c['cookieName'])===1&&is_string($c['cookieValue'])&&strlen($c['cookieValue'])<=8192&&!preg_match('/[\x00-\x20\x7f;]/',$c['cookieValue']));
        $parts=explode('|',$c['cookieValue']);self::demand(count($parts)===4&&$parts[0]==='nextcms_write_'.str_replace('-','',$run)&&$parts[1]===(string)$c['expiresAt']&&$parts[2]!==''&&preg_match('/^[a-f0-9]{64}$/D',$parts[3])===1);return$c;
    }
    private static function monotonic():float{return hrtime(true)/1000000000;}
    private static function fresh(array $c,float $deadline):void{if($c['expiresAt']<=time()||self::monotonic()>=$deadline){self::$reason='deadline';self::demand(false);}}
    private static function mutation():string{$h=bin2hex(random_bytes(16));return substr($h,0,8).'-'.substr($h,8,4).'-4'.substr($h,13,3).'-'.dechex((hexdec($h[16])&3)|8).substr($h,17,3).'-'.substr($h,20);}
    /** Strict raw JSON before trusting PHP's duplicate-key/coercion behavior. */
    private static function decode(string $raw):array{
        self::demand(strlen($raw)<=self::MAX&&!str_starts_with($raw,"\xef\xbb\xbf")&&preg_match('//u',$raw)===1);
        $value=json_decode($raw,true,32,JSON_THROW_ON_ERROR);self::demand(is_array($value));$objects=[];
        for($i=0,$length=strlen($raw);$i<$length;$i++){
            if($raw[$i]==='{'){$objects[]=[];continue;}if($raw[$i]==='}') {array_pop($objects);continue;}
            if($raw[$i]==='"'){
                $start=$i++;for(;$i<$length;$i++){if($raw[$i]==='\\'){$i++;continue;}if($raw[$i]==='"')break;}
                $next=$i+1;while($next<$length&&str_contains(" \t\r\n",$raw[$next]))$next++;
                if(($raw[$next]??'')===':'){$key=json_decode(substr($raw,$start,$i-$start+1),true,32,JSON_THROW_ON_ERROR);$last=count($objects)-1;self::demand($last>=0&&!in_array($key,['__proto__','prototype','constructor'],true)&&!isset($objects[$last][$key]));$objects[$last][$key]=true;}
                continue;
            }
            if(str_contains('-0123456789',$raw[$i])){
                $start=$i;while($i+1<$length&&str_contains('0123456789eE+-.',$raw[$i+1]))$i++;$number=substr($raw,$start,$i-$start+1);
                self::demand(preg_match('/^(?:0|[1-9][0-9]*)$/D',$number)===1&&strlen($number)<=16&&(strlen($number)<16||strcmp($number,'9007199254740991')<=0));
            }
        }
        return$value;
    }
    private static function headers(array $rows,bool $preview=false):array{
        self::demand(count($rows)<=64);$h=[];$size=0;foreach($rows as$k=>$v){self::demand(is_string($k)&&is_string($v)&&preg_match('/^[a-zA-Z0-9-]+$/D',$k)===1&&!preg_match('/[\x00-\x1f\x7f]/',$v));$size+=strlen($k)+strlen($v);self::demand($size<=16384);$k=strtolower($k);self::demand(!array_key_exists($k,$h));$h[$k]=$v;}
        self::demand(!isset($h['location'])&&preg_match('/^application\/json(?:\s*;|$)/i',$h['content-type']??'')===1&&($h['x-content-type-options']??'')==='nosniff');
        $cache=array_map('trim',explode(',',strtolower($h['cache-control']??'')));$vary=array_map('trim',explode(',',strtolower($h['vary']??'')));self::demand(in_array('private',$cache,true)&&in_array('no-store',$cache,true)&&in_array('cookie',$vary,true));
        $encoding=strtolower($h['content-encoding']??'identity');self::demand(in_array($encoding,['identity','gzip','br','deflate'],true));$h['content-encoding']=$encoding;
        if(isset($h['content-length']))self::demand(preg_match('/^(?:0|[1-9][0-9]*)$/D',$h['content-length'])===1&&strlen($h['content-length'])<=5&&(int)$h['content-length']<=self::MAX);
        if($preview){$robots=array_map('trim',explode(',',strtolower($h['x-robots-tag']??'')));foreach(['noindex','nofollow','noarchive']as$r)self::demand(in_array($r,$robots,true));}return$h;
    }
    /** Native cURL receives only a request generated by this fixed workflow. */
    private static function wire(array $q):array{
        self::demand(extension_loaded('curl'));$curl=curl_init($q['url']);self::demand($curl!==false);$body='';$headers=[];$headerBytes=0;$failed=false;$deadline=self::monotonic()+$q['timeoutMs']/1000;
        try{
            $lines=[];foreach($q['headers']as$k=>$v)$lines[]=$k.': '.$v;
            self::demand(curl_setopt_array($curl,[CURLOPT_CUSTOMREQUEST=>$q['method'],CURLOPT_HTTPHEADER=>$lines,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_MAXREDIRS=>0,CURLOPT_PROTOCOLS=>CURLPROTO_HTTP,CURLOPT_REDIR_PROTOCOLS=>CURLPROTO_HTTP,CURLOPT_PROXY=>'',CURLOPT_NETRC=>CURL_NETRC_IGNORED,CURLOPT_CONNECTTIMEOUT_MS=>min(3000,$q['timeoutMs']),CURLOPT_TIMEOUT_MS=>$q['timeoutMs'],CURLOPT_NOSIGNAL=>true,CURLOPT_ENCODING=>'',CURLOPT_HEADER=>false,CURLOPT_RETURNTRANSFER=>false,CURLOPT_NOPROGRESS=>false,
                CURLOPT_XFERINFOFUNCTION=>static function($ch,$total,$downloaded,$uploadTotal,$uploaded)use(&$failed,$deadline){if($downloaded>self::MAX||self::monotonic()>=$deadline){$failed=true;return 1;}return 0;},
                CURLOPT_WRITEFUNCTION=>static function($ch,string $part)use(&$body,&$failed,$deadline){if(self::monotonic()>=$deadline||strlen($body)+strlen($part)>self::MAX){$failed=true;return 0;}$body.=$part;return strlen($part);},
                CURLOPT_HEADERFUNCTION=>static function($ch,string $line)use(&$headers,&$headerBytes,&$failed,$deadline){$headerBytes+=strlen($line);if($headerBytes>16384||self::monotonic()>=$deadline){$failed=true;return 0;}$trim=rtrim($line,"\r\n");if(preg_match('#^HTTP/[0-9.]+ [0-9]{3}(?: |$)#',$trim)){ $headers=[];return strlen($line);}if($trim==='')return strlen($line);$pair=explode(':',$trim,2);if(count($pair)!==2){$failed=true;return 0;}$key=strtolower($pair[0]);if(isset($headers[$key])){if(!in_array($key,['vary','cache-control'],true)){$failed=true;return 0;}$headers[$key].=','.trim($pair[1]);}else$headers[$key]=trim($pair[1]);return strlen($line);}
            ]));
            if($q['body']!==null)self::demand(curl_setopt($curl,CURLOPT_POSTFIELDS,$q['body']));$ok=curl_exec($curl);$status=curl_getinfo($curl,CURLINFO_RESPONSE_CODE);
            self::demand($ok!==false&&!$failed&&curl_errno($curl)===0&&self::monotonic()<$deadline&&is_int($status));return['status'=>$status,'headers'=>$headers,'body'=>$body];
        }finally{curl_close($curl);}
    }
    private static function request(array $c,string $path,?array $payload,?callable $adapter,float $deadline,bool $preview=false):array{
        self::$requestNumber++;self::demand(self::$requestNumber>=1&&self::$requestNumber<=9);self::$phase=self::PHASES[self::$requestNumber+1];self::$reason='transport';self::$status=null;
        self::fresh($c,$deadline);$headers=['Accept'=>'application/json','Cookie'=>$c['cookieName'].'='.$c['cookieValue'],'Origin'=>$c['publicOrigin'],'Sec-Fetch-Site'=>'same-origin'];$body=null;if($payload!==null){$headers['Content-Type']='application/json';$body=json_encode($payload,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);self::demand(strlen($body)<=8192);}
        $q=['method'=>$payload===null?'GET':'POST','url'=>$c['origin'].$path,'headers'=>$headers,'body'=>$body,'timeoutMs'=>max(1,min(15000,(int)floor(($deadline-self::monotonic())*1000))),'maxBytes'=>self::MAX];
        $callDeadline=self::monotonic()+$q['timeoutMs']/1000;$r=$adapter?$adapter($q):self::wire($q);self::fresh($c,$deadline);if(self::monotonic()>=$callDeadline){self::$reason='deadline';self::demand(false);}self::$reason='status';self::$status=is_array($r)&&is_int($r['status']??null)&&$r['status']>=100&&$r['status']<=599?$r['status']:null;self::demand(is_array($r));self::keys($r,['status','headers','body']);self::demand($r['status']===200&&is_array($r['headers'])&&is_string($r['body']));self::$reason='headers';$h=self::headers($r['headers'],$preview);
        if(isset($h['content-length'])&&($h['content-encoding']??'identity')==='identity')self::demand((int)$h['content-length']===strlen($r['body']));self::$reason='json';$decoded=self::decode($r['body']);self::$reason='dto';return$decoded;
    }
    private static function summary(array $d,int $id,string $uuid):void{
        self::demand($d['id']==='wp:'.$id&&$d['source']==='wordpress'&&$d['sourceId']===$id&&$d['publicId']===$uuid&&$d['resource']===self::RESOURCE&&$d['category']==='rescue'&&$d['status']==='draft'&&$d['publicUrl']===null&&$d['publishedAt']===null);
        self::version($d['version']);self::text($d['title'],1200);if($d['author']!==null)self::text($d['author'],800);foreach(['createdAt','modifiedAt','publishedAt']as$key)self::date($d[$key]);self::demand(is_array($d['operations']));self::keys($d['operations'],['view','create','edit','delete']);foreach($d['operations']as$v)self::demand(is_bool($v));self::demand($d['operations']['view']&&$d['operations']['edit']&&!$d['operations']['create']&&!$d['operations']['delete']);
    }
    private static function document(array $d,int $id,string $uuid):array{
        $required=[...self::SUMMARY,'html','compatibility'];$optional=['featuredPhoto','lifecycle','trash','visibility','scheduledAt'];self::demand(!array_diff($required,array_keys($d))&&!array_diff(array_keys($d),[...$required,...$optional]));self::summary($d,$id,$uuid);self::text($d['html'],self::MAX);
        self::demand(is_array($d['compatibility']));self::keys($d['compatibility'],['editable','warnings']);self::demand($d['compatibility']['editable']===true&&$d['compatibility']['warnings']===[]);
        foreach(['featuredPhoto','scheduledAt']as$key)self::demand(!isset($d[$key]));foreach(['lifecycle'=>['publish','unpublish'],'trash'=>['trash','untrash'],'visibility'=>['private','draft','schedule','cancelSchedule']]as$key=>$names)if(isset($d[$key])){self::demand(is_array($d[$key]));self::keys($d[$key],$names);foreach($d[$key]as$v)self::demand($v===false);}return$d;
    }
    private static function page(array $page,array $owners):void{
        self::keys($page,['items','total','page','perPage','hasMore']);self::demand(is_array($page['items'])&&array_is_list($page['items'])&&count($page['items'])===count($owners)&&$page['total']===count($owners)&&$page['page']===1&&$page['perPage']===20&&$page['hasMore']===false);$seen=[];
        foreach($page['items']as$item){self::demand(is_array($item));self::keys($item,self::SUMMARY);$id=self::positive($item['sourceId']);self::demand(isset($owners[$id])&&!isset($seen[$id]));self::summary($item,$id,$owners[$id]);$seen[$id]=true;}
    }
    private static function same($a,$b):bool{if(is_array($a)&&is_array($b)){if(!array_is_list($a))ksort($a);if(!array_is_list($b))ksort($b);if(array_keys($a)!==array_keys($b))return false;foreach($a as$k=>$v)if(!self::same($v,$b[$k]))return false;return true;}return$a===$b;}
    private static function detailPath(int $id):string{return'/api/cms/detail?resource=stories.rescue&id=wp%3A'.$id;}
    /** Credentials stay in caller RAM; injected callbacks do not prove real HTTP. */
    public static function qualify(array $context,?callable $http=null):array{
        self::reset('context');
        try{
            $c=self::context($context);$deadline=self::monotonic()+120;$workspace=self::request($c,'/api/cms/workspace',null,$http,$deadline);self::keys($workspace,['actor','resources','writesEnabled']);self::demand(is_array($workspace['actor']));self::keys($workspace['actor'],['id','label']);self::demand($workspace['actor']['id']===$c['actorId']);self::text($workspace['actor']['label'],800);self::demand($workspace['writesEnabled']===true&&is_array($workspace['resources'])&&array_is_list($workspace['resources'])&&count($workspace['resources'])===1);
            $r=$workspace['resources'][0];self::demand(is_array($r));self::keys($r,['id','label','group','type','placement','publicUrl','operations','bulkPublication']);self::demand($r['id']===self::RESOURCE&&$r['type']==='stories'&&$r['bulkPublication']===false&&self::same($r['operations'],['view'=>true,'create'=>true,'edit'=>false,'delete'=>false]));foreach(['label','group','placement']as$key)self::text($r[$key],2000);self::demand($r['publicUrl']==='https://weact-new.devfor.link/?view=stories&tab=rescue');
            self::page(self::request($c,'/api/cms/items?resource=stories.rescue',null,$http,$deadline),[$c['rootId']=>$c['publicId']]);self::document(self::request($c,self::detailPath($c['rootId']),null,$http,$deadline),$c['rootId'],$c['publicId']);
            $createMutation=self::mutation();$title='합성 CMS HTTP 초안 '.$c['run'];$created=self::request($c,'/api/cms/create',['resource'=>self::RESOURCE,'title'=>$title,'category'=>'rescue','mutationId'=>$createMutation],$http,$deadline);$id=self::positive($created['sourceId']??null);$uuid=self::uuid($created['publicId']??null);self::demand($id!==$c['rootId']&&$uuid!==$c['publicId']);$created=self::document($created,$id,$uuid);self::demand($created['title']===$title);
            self::page(self::request($c,'/api/cms/items?resource=stories.rescue',null,$http,$deadline),[$c['rootId']=>$c['publicId'],$id=>$uuid]);$before=self::document(self::request($c,self::detailPath($id),null,$http,$deadline),$id,$uuid);self::demand(self::same($before,$created));
            $html='<p>합성 CMS HTTP 저장 검수</p><table data-weact-table="1"><tbody><tr><th colspan="1" rowspan="1"><p>항목</p></th><th colspan="1" rowspan="1"><p>내용</p></th></tr><tr><td colspan="1" rowspan="1"><p>초안</p></td><td colspan="1" rowspan="1"><p>표 저장 확인</p></td></tr></tbody></table>';$saveMutation=self::mutation();self::demand($saveMutation!==$createMutation);
            $saved=self::document(self::request($c,'/api/cms/save',['id'=>'wp:'.$id,'resource'=>self::RESOURCE,'version'=>$before['version'],'title'=>$title,'html'=>$html,'category'=>'rescue','intent'=>'draft','mutationId'=>$saveMutation],$http,$deadline),$id,$uuid);self::demand($saved['version']!==$before['version']&&$saved['title']===$title&&$saved['html']===$html);
            $unchangedBefore=$before;$unchangedAfter=$saved;foreach(['version','modifiedAt','title','html']as$key){unset($unchangedBefore[$key],$unchangedAfter[$key]);}self::demand(self::same($unchangedBefore,$unchangedAfter));
            $reopened=self::document(self::request($c,self::detailPath($id),null,$http,$deadline),$id,$uuid);self::demand(self::same($saved,$reopened));$preview=self::request($c,'/api/cms/content/wp%3A'.$id.'/preview',array_intersect_key($reopened,array_flip(['resource','version','title','html'])),$http,$deadline,true);self::keys($preview,['resource','id','version','title','html']);foreach(['resource','id','version','title']as$key)self::demand($preview[$key]===$reopened[$key]);self::demand($preview['html']===str_replace(' data-weact-table="1"','',$html));
            return['result'=>'PASS','run'=>$c['run'],'rootId'=>'wp:'.$c['rootId'],'rootPublicId'=>$c['publicId'],'createdId'=>'wp:'.$id,'publicId'=>$uuid,'initialVersion'=>$before['version'],'savedVersion'=>$saved['version'],'contentSha256'=>hash('sha256',$html),'previewSha256'=>hash('sha256',$preview['html']),'httpRequests'=>9,'createRequests'=>1,'draftSaveRequests'=>1,'freshReopens'=>1,'privatePreviewRequests'=>1,'publishRequests'=>0,'mockWorkflowVerified'=>$http!==null,'httpWorkflowVerified'=>$http===null,'actualHttpAcceptance'=>false,'cleanupVerified'=>false,'customerConservationVerified'=>false];
        }catch(Throwable $ignored){throw new RuntimeException(self::ERROR);}
    }
    private static function integerEnvironment(string $key):int{$v=getenv($key);self::demand(is_string($v)&&preg_match('/^[1-9][0-9]{0,15}$/D',$v)===1&&(strlen($v)<16||strcmp($v,'9007199254740991')<=0));return(int)$v;}
    public static function main():int{
        ini_set('display_errors','0');ini_set('log_errors','0');error_reporting(0);self::reset('entry');
        try{
            self::demand(PHP_SAPI==='cli'&&($_SERVER['SCRIPT_FILENAME']??null)===self::ENTRY&&($_SERVER['argv']??null)===[self::ENTRY]&&($_SERVER['argc']??null)===1&&realpath(self::ENTRY)===self::ENTRY&&is_file(self::ENTRY)&&is_readable(self::ENTRY)&&!is_writable(self::ENTRY));
            self::demand(getenv('WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL')==='exec-ram'&&getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE')==='1');
            $c=['run'=>getenv('WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN'),'origin'=>getenv('WEACT_NEXT_CMS_PRIVATE_NEXT_ORIGIN'),'publicOrigin'=>'https://weact-new.devfor.link','cookieName'=>getenv('WEACT_NEXT_CMS_PRIVATE_COOKIE_NAME'),'cookieValue'=>getenv('WEACT_NEXT_CMS_PRIVATE_COOKIE_VALUE'),'actorId'=>self::integerEnvironment('WEACT_NEXT_CMS_PRIVATE_ACTOR_ID'),'rootId'=>self::integerEnvironment('WEACT_NEXT_CMS_PRIVATE_ROOT_ID'),'publicId'=>getenv('WEACT_NEXT_CMS_PRIVATE_ROOT_PUBLIC_ID'),'expiresAt'=>self::integerEnvironment('WEACT_NEXT_CMS_PRIVATE_SESSION_EXPIRES_AT')];
            echo 'WEACT_PRIVATE_DRAFT_HTTP_JSON='.json_encode(self::qualify($c),JSON_THROW_ON_ERROR)."\n";return 0;
        }catch(Throwable $ignored){echo 'WEACT_PRIVATE_DRAFT_HTTP_JSON='.json_encode(self::failure(),JSON_THROW_ON_ERROR)."\n";return 1;}
    }
}
if(!defined('WEACT_PRIVATE_DRAFT_HTTP_LIBRARY_ONLY'))exit(NextCmsPrivateDraftHttp::main());
