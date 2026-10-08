<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/SigV4.php';
$headers=\Weact\SigV4::headers('GET','examplebucket.s3.amazonaws.com','/test.txt','us-east-1',
 'AKIAIOSFODNN7EXAMPLE','wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY','',new DateTimeImmutable('2013-05-24T00:00:00Z'),['range'=>'bytes=0-9']);
if (!str_ends_with($headers['authorization'],'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41')) { throw new RuntimeException('AWS official signature vector mismatch'); }
if ($headers['x-amz-content-sha256']!==hash('sha256','')) { throw new RuntimeException('Payload not signed'); }
echo "storage signature assertions passed\n";
