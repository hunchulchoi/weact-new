<?php
declare(strict_types=1);
namespace Weact;

/** Credentials-free PDO port for sole ContentsSearchSource-generated SQL.
 * No request/user SQL is supported. Never bootstrap WordPress or mutate rows. */
final class PdoContentsSearchReader
{
    private \PDO $pdo;
    private const CAP=8388608;
    public function __construct(\PDO $pdo)
    {
        try{
            if($pdo->getAttribute(\PDO::ATTR_DRIVER_NAME)!=='mysql')throw new \RuntimeException();
            if(!$pdo->setAttribute(\PDO::ATTR_ERRMODE,\PDO::ERRMODE_EXCEPTION)||!$pdo->setAttribute(\PDO::ATTR_EMULATE_PREPARES,false)
                // pdo_mysql's first driver-specific attribute is 1000. The
                // numeric fallback permits native PDO test doubles without that
                // extension; real connections still require the mysql driver.
                ||!$pdo->setAttribute(defined('PDO::MYSQL_ATTR_USE_BUFFERED_QUERY')?constant('PDO::MYSQL_ATTR_USE_BUFFERED_QUERY'):1000,false)
                ||$pdo->getAttribute(\PDO::ATTR_ERRMODE)!==\PDO::ERRMODE_EXCEPTION
                // pdo_mysql reports this disabled boolean as int 0 on some builds.
                // Strict matching preserves refusal of strings, floats and enabled values.
                ||!in_array($pdo->getAttribute(\PDO::ATTR_EMULATE_PREPARES),[false,0],true))throw new \RuntimeException();
        }catch(\Throwable $e){throw new \RuntimeException('Search source unavailable');}
        $this->pdo=$pdo;
    }
    private static function validate(string $sql,array $params): void
    {
        if(strlen($sql)>65536||!preg_match('/^SELECT [a-zA-Z0-9_:.(),<>*=+\s-]+ LIMIT :limit$/D',$sql)
            ||preg_match('/(?:--|\/\*|\*\/|[;#@\x00-\x08\x0b\x0c\x0e-\x1f\x7f])|\b(?:INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|TRUNCATE|CALL|DO|EXECUTE|INTO|OUTFILE|DUMPFILE|LOAD_FILE|SLEEP|BENCHMARK|GET_LOCK|RELEASE_LOCK|LOCK|FOR|UNION|PROCEDURE)\b/i',$sql))throw new \DomainException('Invalid source query');
        preg_match_all('/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/',$sql,$functions);
        foreach($functions[1]as$function)if(!in_array(strtoupper($function),['COUNT','COALESCE','IN','AND','OR','WHERE'],true))throw new \DomainException('Invalid source query');
        preg_match_all('/:([a-zA-Z_][a-zA-Z0-9_]*)/',$sql,$matches);$names=$matches[1];$keys=array_keys($params);$sorted=$names;sort($sorted);sort($keys);
        if(count($params)>128||count($names)!==count(array_unique($names))||$sorted!==$keys
            ||!is_int($params['limit']??null)||$params['limit']<1||$params['limit']>100)throw new \DomainException('Invalid source parameters');
        foreach($params as$value){
            if(is_int($value)){if($value<0||$value>9007199254740991)throw new \DomainException('Invalid source parameters');}
            elseif(!is_string($value)||strlen($value)>4096||!mb_check_encoding($value,'UTF-8')||preg_match('/[\x00-\x1f\x7f]/',$value))throw new \DomainException('Invalid source parameters');
        }
    }
    public function __invoke(string $sql,array $params): array
    {
        self::validate($sql,$params);$statement=null;$rows=[];$failed=false;$closed=true;$size=0;
        try{
            $statement=$this->pdo->prepare($sql);if(!$statement instanceof \PDOStatement)throw new \RuntimeException();
            foreach($params as$name=>$value)if(!$statement->bindValue(':'.$name,$value,is_int($value)?\PDO::PARAM_INT:\PDO::PARAM_STR))throw new \RuntimeException();
            if(!$statement->execute())throw new \RuntimeException();
            while(($row=$statement->fetch(\PDO::FETCH_ASSOC))!==false){
                if(!is_array($row)||count($rows)>=$params['limit'])throw new \RuntimeException();
                foreach($row as$key=>$value)if(!is_string($key)||(!is_string($value)&&!is_int($value)&&$value!==null))throw new \RuntimeException();
                $size+=strlen(json_encode($row,JSON_THROW_ON_ERROR));if($size>self::CAP)throw new \RuntimeException();$rows[]=$row;
            }
            if($statement->errorCode()!=='00000')throw new \RuntimeException();
        }catch(\Throwable $e){$failed=true;}
        finally{if($statement instanceof \PDOStatement){try{$closed=$statement->closeCursor();}catch(\Throwable $e){$closed=false;}}}
        if($failed||!$closed)throw new \RuntimeException('Search source unavailable');return$rows;
    }
}
