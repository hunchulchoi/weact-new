<?php
declare(strict_types=1);
namespace Weact;
final class SigV4
{
    public static function canonicalQuery(array $params): string
    {
        $pairs=[];
        foreach ($params as $key=>$value) { $pairs[]=[rawurlencode((string)$key),rawurlencode((string)$value)]; }
        usort($pairs,fn($a,$b)=>strcmp($a[0],$b[0])?:strcmp($a[1],$b[1]));
        return implode('&',array_map(fn($p)=>$p[0].'='.$p[1],$pairs));
    }
    public static function headers(string $method,string $host,string $path,string $region,string $access,string $secret,string $body,\DateTimeImmutable $now,array $extra=[],array $query=[]): array
    {
        $now=$now->setTimezone(new \DateTimeZone('UTC')); $date=$now->format('Ymd'); $stamp=$now->format('Ymd\THis\Z');
        $headers=array_replace($extra,['host'=>$host,'x-amz-content-sha256'=>hash('sha256',$body),'x-amz-date'=>$stamp]);
        ksort($headers); $canonical='';
        foreach ($headers as $key=>$value) { $canonical.=$key.':'.trim(preg_replace('/\s+/',' ',$value))."\n"; }
        $signed=implode(';',array_keys($headers));
        $request=$method."\n".$path."\n".self::canonicalQuery($query)."\n".$canonical."\n".$signed."\n".$headers['x-amz-content-sha256'];
        $scope="$date/$region/s3/aws4_request";
        $toSign="AWS4-HMAC-SHA256\n$stamp\n$scope\n".hash('sha256',$request);
        $key=hash_hmac('sha256',$date,'AWS4'.$secret,true);
        foreach ([$region,'s3','aws4_request'] as $part) { $key=hash_hmac('sha256',$part,$key,true); }
        $signature=hash_hmac('sha256',$toSign,$key);
        $headers['authorization']="AWS4-HMAC-SHA256 Credential=$access/$scope,SignedHeaders=$signed,Signature=$signature";
        return $headers;
    }
}
