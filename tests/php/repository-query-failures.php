<?php
declare(strict_types=1);

// Compose the existing transaction/receipt mock and run its unchanged contract.
// Its diagnostics are synthetic, but only this suite's allowlisted case labels
// are printed so a future SQL/row diagnostic can never enter test output.
ob_start();
try { require __DIR__.'/repository-receipt.php'; }
catch (\Throwable $error) { ob_end_clean(); echo "FAIL prerequisite receipt contract\n"; exit(1); }
ob_end_clean();

final class QueryFailureWpdb extends MockWpdb
{
    public bool $overrideLockedRow=false;
    public $lockedRow=null;
    public ?string $lockedError=null;
    public $galleryCount=0;
    public ?string $galleryError=null;
    public bool $overrideSpecies=false;
    public $speciesResult=1;
    public ?string $speciesError=null;
    public bool $overrideFinalRow=false;
    public string $finalRowMode='array';
    public ?string $finalRowError=null;
    public ?array $tablesAtFinalRead=null;

    public function get_row(string $sql,string $output_type=ARRAY_A)
    {
        $this->last_error=null;
        if ($this->overrideLockedRow && str_ends_with($sql,' FOR UPDATE')) {
            $this->last_error=$this->lockedError;
            return $this->lockedRow;
        }
        $row=parent::get_row($sql,$output_type);
        if ($this->overrideFinalRow && !str_ends_with($sql,' FOR UPDATE')) {
            $this->tablesAtFinalRead=$this->tables;
            $this->last_error=$this->finalRowError;
            return $this->finalRowMode==='array'?$row:($this->finalRowMode==='false'?false:null);
        }
        return $row;
    }
    public function get_var(string $sql)
    {
        $this->last_error=null;
        if (str_contains($sql,'SELECT COUNT(*) FROM '.$this->prefix.'weact_animal_media')) {
            $this->last_error=$this->galleryError;
            return $this->galleryCount;
        }
        if ($this->overrideSpecies && str_contains($sql,'SELECT id FROM '.$this->prefix.'weact_species')) {
            $this->last_error=$this->speciesError;
            return $this->speciesResult;
        }
        return parent::get_var($sql);
    }
}

$queryAssertions=0;
$queryFailures=[];
function queryCheck(bool $condition): void {
    global $queryAssertions;
    $queryAssertions++;
    if (!$condition) throw new \LogicException('Contract assertion failed');
}
function queryCase(string $label,callable $test): void {
    global $queryFailures;
    try { $test(); } catch (\Throwable $error) { $queryFailures[]=$label; }
}
function queryException(callable $call,string $class): void {
    $caught=null;
    try { $call(); } catch (\Throwable $error) { $caught=$error; }
    // Conflict extends RuntimeException: exact type proves SQL errors stay SQL errors.
    queryCheck($caught!==null && get_class($caught)===$class);
    if ($caught!==null) {
        queryCheck(!str_contains($caught->getMessage(),'PRIVATE_SQL_SENTINEL'));
        queryCheck(!str_contains($caught->getMessage(),'PRIVATE_ROW_SENTINEL'));
    }
}
function querySaveException(\Weact\Repository $repo,array $input,?int $expectedVersion,string $class,bool &$receipt): void {
    $callback=function()use(&$receipt){$receipt=true;};
    queryException(fn()=>$repo->save($input,'operator','fixture-query-test',$expectedVersion,'',$callback),$class);
}
function queryFixture(bool $published=false): array {
    $db=new QueryFailureWpdb();
    $repo=new \Weact\Repository($db);
    $row=$repo->save(['name'=>'합성 조회 검증 개체','species_code'=>'dog','sex'=>'unknown'],'operator','fixture-query-test',null);
    if ($published) {
        $db->tables[$db->prefix.'weact_animals'][0]['publication_status']='published';
        $row=$repo->get($row['public_id']);
    }
    $db->txLog=[];
    return [$db,$repo,$row];
}
function queryInput(array $row): array {
    return ['public_id'=>$row['public_id'],'name'=>'합성 수정 개체','species_code'=>'dog','sex'=>'unknown','videos'=>[]];
}
function queryNoWrite(QueryFailureWpdb $db,array $before,bool $receipt): void {
    queryCheck(!$receipt);
    queryCheck($db->tables===$before);
    queryCheck($db->txLog===['START TRANSACTION','ROLLBACK']);
    queryCheck(!$db->inTransaction);
}

// Missing data is valid only when the locked SELECT itself succeeded.
foreach ([
    ['null-with-error',null,'PRIVATE_SQL_SENTINEL'],
    ['false-clean',false,null],
    ['false-with-error',false,'PRIVATE_SQL_SENTINEL'],
    ['row-with-error','row','PRIVATE_SQL_SENTINEL'],
    ['null-with-string-zero-error',null,'0'],
    ['empty-array',[],null],
    ['integer',1,null],
    ['true',true,null],
    ['string','PRIVATE_ROW_SENTINEL',null],
    ['object',new \stdClass(),null],
] as [$label,$value,$error]) {
    queryCase('locked-get-'.$label,function()use($value,$error) {
        [$db,$repo,$row]=queryFixture();
        $db->overrideLockedRow=true;
        $db->lockedRow=$value==='row'?array_replace($row,['name'=>'PRIVATE_ROW_SENTINEL']):$value;
        $db->lockedError=$error;
        queryException(fn()=>$repo->get($row['public_id'],true),\RuntimeException::class);
        queryCheck($db->txLog===[]);
    });
    foreach ([null,1] as $expectedVersion) {
        queryCase('locked-save-'.$label.'-'.($expectedVersion===null?'no-version':'version'),function()use($value,$error,$expectedVersion) {
            [$db,$repo,$row]=queryFixture();
            $before=$db->tables;$receipt=false;
            $db->overrideLockedRow=true;
            $db->lockedRow=$value==='row'?array_replace($row,['name'=>'PRIVATE_ROW_SENTINEL']):$value;
            $db->lockedError=$error;
            querySaveException($repo,queryInput($row),$expectedVersion,\RuntimeException::class,$receipt);
            queryNoWrite($db,$before,$receipt);
        });
    }
}

// Invalid scalar counts must never be coerced to the safety gate's zero.
$invalidCounts=[
    ['null',null],['false',false],['true',true],['negative-int',-1],['negative-string','-1'],
    ['leading-zero','00'],['positive-leading-zero','01'],['signed-zero','+0'],
    ['leading-space',' 0'],['trailing-space','0 '],['newline',"0\n"],['empty',''],
    ['fraction-float',0.5],['integral-float',0.0],['fraction-string','0.5'],
    ['decimal-zero','0.0'],['exponent','0e0'],['malformed','PRIVATE_ROW_SENTINEL'],
    ['array',[]],['object',new \stdClass()],
];
foreach ($invalidCounts as [$label,$value]) {
    queryCase('gallery-count-'.$label,function()use($value) {
        [$db,$repo,$row]=queryFixture(true);$before=$db->tables;$receipt=false;
        $db->galleryCount=$value;
        querySaveException($repo,queryInput($row),1,\RuntimeException::class,$receipt);
        queryNoWrite($db,$before,$receipt);
    });
}
foreach ([0,'0'] as $value) foreach (['PRIVATE_SQL_SENTINEL','0'] as $error) {
    queryCase('gallery-zero-error-'.gettype($value).'-'.($error==='0'?'zero':'sql'),function()use($value,$error) {
        [$db,$repo,$row]=queryFixture(true);$before=$db->tables;$receipt=false;
        $db->galleryCount=$value;$db->galleryError=$error;
        querySaveException($repo,queryInput($row),1,\RuntimeException::class,$receipt);
        queryNoWrite($db,$before,$receipt);
    });
}
foreach ([null,1] as $value) {
    queryCase('species-error-'.gettype($value),function()use($value) {
        [$db,$repo,$row]=queryFixture(true);$before=$db->tables;$receipt=false;
        $db->overrideSpecies=true;$db->speciesResult=$value;$db->speciesError='PRIVATE_SQL_SENTINEL';
        querySaveException($repo,queryInput($row),1,\RuntimeException::class,$receipt);
        queryNoWrite($db,$before,$receipt);
    });
}
foreach ([0,'0'] as $value) {
    queryCase('gallery-valid-zero-'.gettype($value),function()use($value) {
        [$db,$repo,$row]=queryFixture(true);$receipt=false;
        $db->galleryCount=$value;
        $saved=$repo->save(queryInput($row),'operator','fixture-query-test',1,'',function(array $saved)use($db,&$receipt) {
            queryCheck($db->inTransaction);
            queryCheck(!in_array('COMMIT',$db->txLog,true));
            queryCheck($saved['version']===2);
            $db->insert('test_wp_fixture_receipts',['animal_id'=>$saved['id'],'version'=>$saved['version']]);
            $receipt=true;
        });
        queryCheck($receipt && $saved['version']===2);
        queryCheck($saved['publication_status']==='published');
        queryCheck(count($db->tables['test_wp_fixture_receipts'])===1);
        queryCheck(end($db->txLog)==='COMMIT' && !$db->inTransaction);
    });
}
foreach ([1,'1',2,'12'] as $value) {
    queryCase('gallery-positive-'.gettype($value).'-'.$value,function()use($value) {
        [$db,$repo,$row]=queryFixture(true);$before=$db->tables;$receipt=false;
        $db->galleryCount=$value;
        querySaveException($repo,queryInput($row),1,\DomainException::class,$receipt);
        queryNoWrite($db,$before,$receipt);
    });
}
queryCase('clean-locked-missing-is-null',function() {
    $db=new QueryFailureWpdb();$repo=new \Weact\Repository($db);
    queryCheck($repo->get('11111111-1111-4111-8111-111111111111',true)===null);
});
queryCase('ordinary-read-false-preserves-null-contract',function() {
    $db=new class extends MockWpdb {public function get_row(string $sql,string $output_type=ARRAY_A){return false;}};
    queryCheck((new \Weact\Repository($db))->get('11111111-1111-4111-8111-111111111111')===null);
});
queryCase('clean-missing-expected-version-is-conflict',function() {
    $db=new QueryFailureWpdb();$repo=new \Weact\Repository($db);$before=$db->tables;$receipt=false;
    querySaveException($repo,['public_id'=>'11111111-1111-4111-8111-111111111111','name'=>'합성 신규 개체','species_code'=>'dog'],1,\Weact\Conflict::class,$receipt);
    queryNoWrite($db,$before,$receipt);
});

// These failures happen AFTER UPDATE, external-link replacement and event
// insertion. They must undo DML, unlike the pre-write query fences above.
$finalReadCases=[];
foreach (['array','null','false'] as $mode) foreach (['PRIVATE_SQL_SENTINEL','0'] as $error) {
    $finalReadCases[]=[$mode,$error];
}
$finalReadCases[]=['null',null];
$finalReadCases[]=['false',null];
foreach ($finalReadCases as [$mode,$error]) {
    queryCase('saved-final-read-'.$mode.'-'.($error===null?'clean':($error==='0'?'zero-error':'sql-error')),function()use($mode,$error) {
        [$db,$repo,$row]=queryFixture();
        $db->insert($db->prefix.'weact_external_links',[
            'animal_id'=>$row['id'],'kind'=>'video','url'=>'https://vimeo.com/123','label'=>'합성 이전 영상','position'=>0,
        ]);
        $before=$db->tables;$db->txLog=[];
        $receiptCalls=0;
        $db->overrideFinalRow=true;$db->finalRowMode=$mode;$db->finalRowError=$error;
        $input=queryInput($row);
        $input['application_status']='open';
        $input['videos']=[['url'=>'https://youtu.be/abcdefghijk','label'=>'합성 새 영상']];
        $callback=function(array $saved)use($db,&$receiptCalls) {
            $receiptCalls++;
            $db->insert('test_wp_fixture_receipts',['animal_id'=>$saved['id'],'version'=>$saved['version']]);
        };
        queryException(fn()=>$repo->save($input,'operator','fixture-query-test',1,'합성 상태 변경 사유',$callback),\RuntimeException::class);
        queryCheck($receiptCalls===0);
        queryCheck($db->tablesAtFinalRead!==null);
        queryCheck($db->tablesAtFinalRead[$db->prefix.'weact_animals'][0]['version']===2);
        queryCheck($db->tablesAtFinalRead[$db->prefix.'weact_animals'][0]['name']==='합성 수정 개체');
        queryCheck($db->tablesAtFinalRead[$db->prefix.'weact_animals'][0]['application_status']==='open');
        queryCheck(count($db->tablesAtFinalRead[$db->prefix.'weact_animal_state_events'])===1);
        queryCheck($db->tablesAtFinalRead[$db->prefix.'weact_external_links'][0]['url']==='https://www.youtube.com/watch?v=abcdefghijk');
        queryCheck($db->txLog===[
            'START TRANSACTION','UPDATE '.$db->prefix.'weact_animals',
            'DELETE '.$db->prefix.'weact_external_links','INSERT '.$db->prefix.'weact_external_links',
            'INSERT '.$db->prefix.'weact_animal_state_events','ROLLBACK',
        ]);
        queryCheck($db->tables===$before);
        queryCheck(!in_array('COMMIT',$db->txLog,true));
        queryCheck(!$db->inTransaction);
    });
}

foreach ($queryFailures as $label) echo 'FAIL '.$label."\n";
if ($queryFailures) {echo 'repository query failures: '.count($queryFailures)." failing cases\n";exit(1);}
echo "repository query failure contract assertions passed: {$queryAssertions} assertions\n";
