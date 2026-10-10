<?php
declare(strict_types=1);
namespace Weact;
require_once __DIR__.'/NativeSearchIndexSnapshot.php';

/** Private filesystem persistence, without serving authority or registration.
 * The directory and its ancestor namespace must be trusted: PHP has no openat
 * directory handles to resist a malicious same-UID namespace replacement. */
final class NativeSearchFileSnapshotStore
{
    private const MAX_FILE_BYTES=16777216+16384;
    private string $directory;
    private array $directoryIdentity;
    private int $uid;
    public function __construct(string $directory)
    {
        try{
            self::require(function_exists('posix_geteuid')&&$directory!==''&&strlen($directory)<=4096&&!str_contains($directory,"\0")&&$directory[0]==='/');
            $this->uid=posix_geteuid();$this->directory=rtrim($directory,'/');
            self::require($this->directory!==''&&@realpath($this->directory)===$this->directory);
            $this->directoryIdentity=$this->directoryStat();
        }catch(\Throwable $error){self::fail();}
    }
    private static function fail(): never {throw new \RuntimeException('Search file snapshot unavailable');}
    private static function require(bool $valid): void {if(!$valid)self::fail();}
    private static function stat(string $path): array|false {clearstatcache(true,$path);return @lstat($path);}
    private function directoryStat(): array
    {
        $prefix='';foreach(explode('/',ltrim($this->directory,'/'))as$part){$prefix.='/'.$part;$stat=self::stat($prefix);
            self::require(is_array($stat)&&($stat['mode']&0170000)===0040000);
        }
        self::require($stat['uid']===$this->uid&&($stat['mode']&07777)===0700);return $stat;
    }
    private function guardDirectory(): void
    {
        $now=$this->directoryStat();self::require($now['dev']===$this->directoryIdentity['dev']&&$now['ino']===$this->directoryIdentity['ino']);
    }
    private function privateStat(array|false $stat): array
    {
        self::require(is_array($stat)&&($stat['mode']&0170000)===0100000&&($stat['mode']&07777)===0600&&$stat['uid']===$this->uid&&$stat['nlink']===1);return $stat;
    }
    private static function same(array $a,array $b): bool
    {
        foreach(['dev','ino','mode','uid','nlink','size','mtime','ctime']as$key)if($a[$key]!==$b[$key])return false;return true;
    }
    private function path(): string {return $this->directory.'/native-search-snapshot.json';}
    private function lock(bool $exclusive)
    {
        $this->guardDirectory();$path=$this->directory.'/.native-search-snapshot.lock';$before=self::stat($path);
        // Shared readers require a provisioned lock and open no write handle.
        // Only exclusive saves may create the permanent private lock.
        if(!$exclusive)self::require($before!==false);
        if($before!==false)$this->privateStat($before);
        $handle=@fopen($path,$before===false?'x+b':($exclusive?'r+b':'rb'));self::require(is_resource($handle));
        try{
            if($before===false)self::require(@chmod($path,0600));
            $actual=$this->privateStat(@fstat($handle));$current=$this->privateStat(self::stat($path));
            self::require(self::same($actual,$current)&&($before===false||self::same($before,$actual)));
            self::require(@flock($handle,($exclusive?LOCK_EX:LOCK_SH)|LOCK_NB));
            self::require(self::same($actual,$this->privateStat(self::stat($path))));$this->guardDirectory();return $handle;
        }catch(\Throwable $error){@fclose($handle);self::fail();}
    }
    private static function canonical(array $snapshot): array
    {
        self::require(array_keys($snapshot)===['generation','recordCount','totalBytes','records']&&is_array($snapshot['records']));
        $canonical=(new NativeSearchIndexSnapshot())->replace($snapshot['records']);self::require($canonical===$snapshot);return $canonical;
    }
    private static function encode(array $snapshot): string
    {
        $json=json_encode($snapshot,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);self::require(strlen($json)<=self::MAX_FILE_BYTES);return $json;
    }
    private function read(): array
    {
        $this->guardDirectory();$path=$this->path();$before=$this->privateStat(self::stat($path));
        self::require($before['size']>0&&$before['size']<=self::MAX_FILE_BYTES);
        $handle=@fopen($path,'rb');self::require(is_resource($handle));
        try{
            self::require(self::same($before,$this->privateStat(@fstat($handle))));$body='';
            while(!feof($handle)){$part=@fread($handle,65536);self::require(is_string($part)&&($part!==''||feof($handle)));$body.=$part;self::require(strlen($body)<=self::MAX_FILE_BYTES);}
            self::require(strlen($body)===$before['size']&&self::same($before,$this->privateStat(@fstat($handle)))&&self::same($before,$this->privateStat(self::stat($path))));
        }finally{@fclose($handle);}
        $decoded=json_decode($body,true,32,JSON_THROW_ON_ERROR);self::require(is_array($decoded));$canonical=self::canonical($decoded);
        // Store files are canonical bytes. This rejects duplicate/escaped-alias
        // JSON keys, invalid UTF-8, float integers, extras and alternate syntax.
        self::require(self::encode($canonical)===$body);$this->guardDirectory();return $canonical;
    }
    public function load(): array
    {
        $lock=null;try{$lock=$this->lock(false);return $this->read();}
        catch(\Throwable $error){self::fail();}finally{if(is_resource($lock)){@flock($lock,LOCK_UN);@fclose($lock);}}
    }
    public function save(array $snapshot,?string $expectedPreviousGeneration): array
    {
        $lock=null;$handle=null;$temporary=null;$identity=null;
        try{
            self::require($expectedPreviousGeneration===null||preg_match('/^[a-f0-9]{64}$/D',$expectedPreviousGeneration)===1);
            $this->guardDirectory();$canonical=self::canonical($snapshot);$json=self::encode($canonical);$lock=$this->lock(true);
            $existing=self::stat($this->path());
            if($expectedPreviousGeneration===null)self::require($existing===false);
            else{self::require($existing!==false);$current=$this->read();self::require($current['generation']===$expectedPreviousGeneration);unset($current);}
            $temporary=$this->directory.'/.native-search-snapshot-'.bin2hex(random_bytes(16)).'.tmp';
            $handle=@fopen($temporary,'x+b');self::require(is_resource($handle));
            $identity=@fstat($handle);self::require(is_array($identity));
            self::require(@chmod($temporary,0600));$identity=$this->privateStat(@fstat($handle));
            $offset=0;$length=strlen($json);
            while($offset<$length){$written=@fwrite($handle,substr($json,$offset,65536));self::require(is_int($written)&&$written>0&&$written<=min(65536,$length-$offset));$offset+=$written;}
            self::require(@fflush($handle));if(function_exists('fsync'))self::require(@fsync($handle));
            $complete=$this->privateStat(@fstat($handle));self::require($complete['size']===$length&&$complete['dev']===$identity['dev']&&$complete['ino']===$identity['ino']);
            self::require(@fclose($handle));$handle=null;$this->guardDirectory();
            self::require(self::same($complete,$this->privateStat(self::stat($temporary))));
            // Recheck the exact previous file identity just before commit;
            // cooperating writers cannot change it while this lock is held.
            $now=self::stat($this->path());self::require($existing===false?$now===false:(is_array($now)&&self::same($existing,$this->privateStat($now))));
            self::require(@rename($temporary,$this->path()));$temporary=null;
            // Rename is the terminal commit: no postcommit failure/compensation.
            return $canonical;
        }catch(\Throwable $error){self::fail();}
        finally{
            if(is_resource($handle))@fclose($handle);
            if($temporary!==null&&is_array($identity)){$now=self::stat($temporary);if(is_array($now)&&$now['dev']===$identity['dev']&&$now['ino']===$identity['ino'])@unlink($temporary);}
            if(is_resource($lock)){@flock($lock,LOCK_UN);@fclose($lock);}
        }
    }
}
