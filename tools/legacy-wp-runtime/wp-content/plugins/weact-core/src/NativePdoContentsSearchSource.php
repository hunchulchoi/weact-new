<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeContentsSearchSource.php';

/** Trusted native-source PDO transport, not a caller-supplied SQL port.
 * The connection owner supplies read-only privileges, transaction/session and
 * deadline configuration. This wrapper never bootstraps WordPress or writes.
 */
final class NativePdoContentsSearchSource
{
    private \PDO $pdo;
    private NativeContentsSearchSource $source;
    private const CAP=8388608;

    public function __construct(\PDO $pdo,string $wordpressTablePrefix)
    {
        // Validate the trusted prefix before touching the existing connection.
        // The final source owns all SQL generation; this closure stays private.
        $this->source=new NativeContentsSearchSource($wordpressTablePrefix,
            fn(string $sql,array $params):array=>$this->read($sql,$params));
        $buffered=defined('PDO::MYSQL_ATTR_USE_BUFFERED_QUERY')?constant('PDO::MYSQL_ATTR_USE_BUFFERED_QUERY'):1000;
        try{
            if($pdo->getAttribute(\PDO::ATTR_DRIVER_NAME)!=='mysql'
                ||!$pdo->setAttribute(\PDO::ATTR_ERRMODE,\PDO::ERRMODE_EXCEPTION)
                ||!$pdo->setAttribute(\PDO::ATTR_EMULATE_PREPARES,false)
                ||!$pdo->setAttribute($buffered,false)
                ||$pdo->getAttribute(\PDO::ATTR_ERRMODE)!==\PDO::ERRMODE_EXCEPTION
                ||!in_array($pdo->getAttribute(\PDO::ATTR_EMULATE_PREPARES),[false,0],true)
                ||!in_array($pdo->getAttribute($buffered),[false,0],true))throw new \RuntimeException();
        }catch(\Throwable $error){throw new \RuntimeException('Search source unavailable');}
        $this->pdo=$pdo;
    }

    /** Private transport only. This does not widen PdoContentsSearchReader's
     * independent grammar or expose generated/arbitrary SQL as a public API.
     */
    private function read(string $sql,array $params):array
    {
        $statement=null;$rows=[];$failed=false;$closed=true;$size=0;
        try{
            if(strlen($sql)>65536||!str_starts_with($sql,'SELECT ')||count($params)>211
                ||!is_int($params['limit']??null)||$params['limit']<1||$params['limit']>100)throw new \RuntimeException();
            preg_match_all('/:([a-zA-Z_][a-zA-Z0-9_]*)/',$sql,$matches);
            $names=$matches[1];$keys=array_keys($params);sort($names);sort($keys);
            if(count($names)!==count(array_unique($names))||$names!==$keys)throw new \RuntimeException();
            foreach($params as$name=>$value){
                if(!is_string($name)||!preg_match('/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/D',$name))throw new \RuntimeException();
                if(is_int($value)){if($value<0||$value>9007199254740991)throw new \RuntimeException();}
                elseif(!is_string($value)||strlen($value)>4096||!mb_check_encoding($value,'UTF-8')||preg_match('/[\x00-\x1f\x7f]/',$value))throw new \RuntimeException();
            }
            $statement=$this->pdo->prepare($sql);if(!$statement instanceof \PDOStatement)throw new \RuntimeException();
            foreach($params as$name=>$value){
                if(!$statement->bindValue(':'.$name,$value,is_int($value)?\PDO::PARAM_INT:\PDO::PARAM_STR))throw new \RuntimeException();
            }
            if(!$statement->execute())throw new \RuntimeException();
            while(($row=$statement->fetch(\PDO::FETCH_ASSOC))!==false){
                if(!is_array($row)||count($rows)>=$params['limit'])throw new \RuntimeException();
                foreach($row as$key=>$value){
                    if(!is_string($key)||(!is_string($value)&&!is_int($value)&&$value!==null))throw new \RuntimeException();
                }
                $size+=strlen(json_encode($row,JSON_THROW_ON_ERROR));
                if($size>self::CAP)throw new \RuntimeException();$rows[]=$row;
            }
            if($statement->errorCode()!=='00000')throw new \RuntimeException();
        }catch(\Throwable $error){$failed=true;}
        finally{
            if($statement instanceof \PDOStatement){
                try{$closed=$statement->closeCursor();}catch(\Throwable $error){$closed=false;}
            }
        }
        if($failed||!$closed)throw new \RuntimeException('Search source unavailable');return $rows;
    }

    public function batch(int $after=0,int $limit=100,?\DateTimeImmutable $asOf=null):array
    {
        return $this->source->batch($after,$limit,$asOf);
    }
    public function current(array $publicIds,?\DateTimeImmutable $asOf=null):array
    {
        return $this->source->current($publicIds,$asOf);
    }

}
