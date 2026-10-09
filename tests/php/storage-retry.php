<?php
declare(strict_types=1);

// Offline signer spy verifies that each attempt is signed again, with identical
// method, object path, and payload. The real SigV4 vector is tested separately.
namespace Weact {
    final class SigV4
    {
        public static array $calls=[];
        public static function headers(string $method,string $host,string $path,string $region,string $access,string $secret,string $body,\DateTimeImmutable $now,array $extra=[],array $query=[]): array
        {
            self::$calls[]=compact('method','host','path','region','body','now','extra','query');
            $hash=hash('sha256',$body);
            return array_replace($extra,[
                'host'=>$host,'x-amz-content-sha256'=>$hash,
                'x-amz-date'=>$now->setTimezone(new \DateTimeZone('UTC'))->format('Ymd\THis\Z'),
                'authorization'=>'synthetic-signature-'.count(self::$calls).'-'.$hash,
            ]);
        }
    }
}
namespace {
    require __DIR__.'/../../wp-content/plugins/weact-core/src/Storage.php';
    require __DIR__.'/../../wp-content/plugins/weact-core/src/ImageProcessor.php';

    final class WP_Error
    {
        public function __construct(public string $code,public string $message){}
    }
    $responses=[];$requests=[];$delays=[];$assertions=0;
    function wp_get_environment_type(): string { return 'production'; }
    function wp_remote_request(string $url,array $args): array|WP_Error
    {
        global $responses,$requests;
        $requests[]=compact('url','args');
        if (!$responses) { throw new \RuntimeException('Test response queue exhausted: extra HTTP attempt'); }
        return array_shift($responses);
    }
    function is_wp_error($result): bool { return $result instanceof WP_Error; }
    function wp_remote_retrieve_response_code(array $result): int { return $result['response']['code']; }
    function wp_remote_retrieve_body(array $result): string { return $result['body']; }
    function check(bool $condition,string $message): void
    {
        global $assertions;
        ++$assertions;
        if (!$condition) { throw new \RuntimeException($message); }
    }
    function response(int $status=200,string $body='synthetic-result'): array
    {
        return ['response'=>['code'=>$status],'body'=>$body];
    }
    function transportFailure(): WP_Error
    {
        return new WP_Error('http_request_failed','Unsafe upstream diagnostic https://synthetic-storage.invalid synthetic-secret synthetic-access Authorization bearer-secret');
    }
    function config(): void
    {
        foreach ([
            'WEACT_S3_ENDPOINT'=>'https://synthetic-storage.invalid',
            'WEACT_S3_ACCESS_KEY'=>'synthetic-access',
            'WEACT_S3_SECRET_KEY'=>'synthetic-secret',
            'WEACT_S3_REGION'=>'us-east-1',
            'WEACT_S3_BUCKET_STAGING'=>'synthetic-stage',
            'WEACT_S3_BUCKET_ORIGINALS'=>'synthetic-originals',
            'WEACT_S3_BUCKET_DERIVATIVES'=>'synthetic-derivatives',
            'WEACT_S3_KEY_PREFIX'=>'weact-new/',
        ] as $key=>$value) { putenv($key.'='.$value); }
    }
    function fixture(array $queue): \Weact\Storage
    {
        global $responses,$requests,$delays;
        $responses=$queue;$requests=[];$delays=[];\Weact\SigV4::$calls=[];
        return new \Weact\Storage(function(int $microseconds): void {
            global $delays;
            $delays[]=$microseconds;
        });
    }
    function attempts(int $count,array $expectedDelays): void
    {
        global $requests,$delays;
        check(count($requests)===$count,'Unexpected HTTP attempt count');
        check(count(\Weact\SigV4::$calls)===$count,'Every attempt must refresh its SigV4 headers');
        check($delays===$expectedDelays,'Unexpected bounded retry backoff');
        foreach ($requests as $request) {
            check($request['args']['redirection']===0,'Storage must not follow redirects');
            check($request['args']['limit_response_size']===\Weact\ImageProcessor::LIMIT+1,'Response must retain its byte cap');
            check($request['args']['timeout']===30,'Each attempt must retain its timeout');
        }
    }
    function failure(callable $operation,string $class,string $message): void
    {
        try { $operation(); }
        catch (\Throwable $error) {
            check($error instanceof $class,'Unexpected exception type');
            check($error->getMessage()===$message,'Unexpected public error message');
            foreach (['synthetic-storage.invalid','synthetic-secret','synthetic-access','Authorization','bearer-secret'] as $hidden) {
                check(!str_contains($error->getMessage(),$hidden),'Upstream diagnostic or credential leaked');
            }
            return;
        }
        throw new \RuntimeException('Expected failure was not raised');
    }

    config();
    // Existing no-argument callers retain their successful first-attempt behavior.
    $responses=[response(200,'unchanged')];$requests=[];\Weact\SigV4::$calls=[];
    check((new \Weact\Storage())->get('originals','originals/synthetic/source.jpg')==='unchanged','Default constructor compatibility');
    check(count($requests)===1,'Default constructor success must make one request');

    // RED on the original implementation: a transport failure is currently fatal.
    $storage=fixture([transportFailure(),response(200,'recovered')]);
    check($storage->get('originals','originals/synthetic/source.jpg')==='recovered','GET must recover after one transient transport error');
    attempts(2,[100000]);
    $storage=fixture([transportFailure(),transportFailure(),response(200,'last-attempt')]);
    check($storage->get('originals','originals/synthetic/source.jpg')==='last-attempt','GET must recover on third attempt');
    attempts(3,[100000,300000]);

    foreach ([429,502,503,504] as $status) {
        $storage=fixture([response($status),response($status),response(200,'')]);
        check($storage->get('originals','originals/synthetic/source.jpg')==='','Transient status must recover with empty response');
        attempts(3,[100000,300000]);
    }

    $payload="synthetic-put\x00\xff\r\n";
    $key='originals/synthetic/immutable-source.jpg';
    $storage=fixture([transportFailure(),response(503),response(204,'')]);
    $storage->put('originals',$key,$payload,'image/jpeg');
    attempts(3,[100000,300000]);
    foreach ($requests as $index=>$request) {
        check($request['url']==='https://synthetic-storage.invalid/synthetic-originals/weact-new/'.$key,'PUT object identity changed between retries');
        check($request['args']['method']==='PUT','PUT method changed');
        check($request['args']['body']===$payload,'PUT payload bytes changed between attempts');
        check($request['args']['headers']['content-type']==='image/jpeg','PUT MIME changed');
        check($request['args']['headers']['x-amz-content-sha256']===hash('sha256',$payload),'PUT signed payload hash changed');
        check($request['args']['headers']['authorization']==='synthetic-signature-'.($index+1).'-'.hash('sha256',$payload),'PUT signature was reused instead of refreshed');
    }

    $storage=fixture([response(502),response(204,'')]);
    $storage->delete('staging','staging/synthetic/pending.jpg');
    attempts(2,[100000]);
    foreach ($requests as $request) {
        check($request['args']['method']==='DELETE' && $request['args']['body']==='','DELETE identity changed');
    }
    $etag=str_repeat('a',32);
    $storage=fixture([transportFailure(),response(204,'')]);
    $storage->deleteMatching('originals',$key,$etag);
    attempts(2,[100000]);
    foreach ($requests as $request) {
        check($request['args']['headers']['if-match']==='"'.$etag.'"','Conditional DELETE lost its ETag');
    }

    $storage=fixture([transportFailure(),transportFailure(),transportFailure(),response()]);
    failure(fn()=>$storage->get('originals',$key),\RuntimeException::class,'Storage transport failed');
    attempts(3,[100000,300000]);
    foreach ([429,502,503,504] as $status) {
        $storage=fixture([response($status),response($status),response($status),response()]);
        failure(fn()=>$storage->get('originals',$key),\RuntimeException::class,'Storage request failed: '.$status);
        attempts(3,[100000,300000]);
    }
    foreach ([301,400,401,403,404,409,412,500] as $status) {
        $storage=fixture([response($status),response()]);
        failure(fn()=>$storage->get('originals',$key),\RuntimeException::class,'Storage request failed: '.$status);
        attempts(1,[]);
    }
    $storage=fixture([response(412),response()]);
    failure(fn()=>$storage->deleteMatching('originals',$key,$etag),\DomainException::class,'ETag mismatch');
    attempts(1,[]);

    $large=str_repeat('x',\Weact\ImageProcessor::LIMIT+1);
    $storage=fixture([response(200,$large),response()]);
    failure(fn()=>$storage->get('originals',$key),\RuntimeException::class,'Storage response too large');
    attempts(1,[]);
    $storage=fixture([response(503,$large),response()]);
    failure(fn()=>$storage->get('originals',$key),\RuntimeException::class,'Storage response too large');
    attempts(1,[]);
    unset($large);

    foreach ([['wrong-kind',$key],['originals','../source.jpg'],['originals','/absolute.jpg'],['originals','bad?key.jpg']] as [$kind,$badKey]) {
        $storage=fixture([response()]);
        failure(fn()=>$storage->get($kind,$badKey),\DomainException::class,'Invalid object key');
        attempts(0,[]);
    }
    $storage=fixture([response()]);
    failure(fn()=>$storage->deleteMatching('originals',$key,'invalid-etag'),\DomainException::class,'Invalid ETag');
    attempts(0,[]);

    $requests=[];\Weact\SigV4::$calls=[];putenv('WEACT_S3_SECRET_KEY=');
    failure(fn()=>new \Weact\Storage(),\RuntimeException::class,'Storage credentials unavailable');
    check(count($requests)===0 && count(\Weact\SigV4::$calls)===0,'Missing configuration must fail before signing or HTTP');
    config();
    echo "storage retry assertions passed: $assertions\n";
}
