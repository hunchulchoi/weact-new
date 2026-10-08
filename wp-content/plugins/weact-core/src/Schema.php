<?php
declare(strict_types=1);
namespace Weact;

final class Schema
{
    public static function statements(string $sql, string $prefix): array
    {
        if (!preg_match('/^[a-zA-Z0-9_]+$/D',$prefix)) { throw new \DomainException('Unsafe table prefix'); }
        $sql = preg_replace('/^--.*$/m','',$sql);
        preg_match_all('/CREATE TABLE\s+([a-z_]+)/i',$sql,$matches);
        foreach ($matches[1] as $name) {
            $sql = preg_replace('/\b(CREATE TABLE|REFERENCES)\s+'.preg_quote($name,'/').'\b/i',
                                '$1 '.$prefix.$name,$sql);
        }
        $sql = preg_replace('/CREATE TABLE\s+/i','CREATE TABLE IF NOT EXISTS ',$sql);
        // Constraint names are schema-wide in MariaDB 11.4: include WordPress prefix.
        $sql = preg_replace_callback('/\bCONSTRAINT\s+([a-z_]+)/i',
                                    fn($m)=>'CONSTRAINT '.$prefix.$m[1],$sql);
        return array_values(array_filter(array_map('trim',explode(';',$sql))));
    }

    public static function install($db, string $schemaPath): void
    {
        $sql = file_get_contents($schemaPath);
        if ($sql === false) { throw new \RuntimeException('Schema file unavailable'); }
        foreach (self::statements($sql,$db->prefix.'weact_') as $statement) {
            if ($db->query($statement) === false) { throw new \RuntimeException('Schema installation failed: '.$db->last_error); }
            // WordPress rejects mixed ascii/utf8 tables as ascii. Keep binary identity
            // comparisons using utf8mb4_bin, and use utf8mb4 for every text column.
            preg_match('/^CREATE TABLE IF NOT EXISTS ([a-zA-Z0-9_]+)/',$statement,$match);
            $table=$match[1];
            foreach ($db->get_results("SHOW FULL COLUMNS FROM `$table`",ARRAY_A) as $column) {
                $binary=($column['Collation']??'')==='ascii_bin';
                if (!$binary && !str_starts_with($column['Collation']??'','latin1_')) { continue; }
                if (!preg_match('/^(varchar\([0-9]+\)|char\([0-9]+\)|text|longtext)$/D',$column['Type']) ||
                    !preg_match('/^[a-zA-Z0-9_]+$/D',$column['Field'])) { throw new \RuntimeException('Unexpected legacy column'); }
                $definition=$column['Type'].' CHARACTER SET utf8mb4 COLLATE '.($binary?'utf8mb4_bin':'utf8mb4_unicode_ci');
                if ($column['Field']==='source_signature' && str_contains($column['Extra'],'GENERATED')) {
                    $definition.=" GENERATED ALWAYS AS (SHA2(CONCAT(source_host,source_path,'?',source_query),256)) STORED";
                } else {
                    $definition.=' '.($column['Null']==='YES'?'NULL':'NOT NULL');
                    if ($column['Default']!==null) { $definition.=$db->prepare(' DEFAULT %s',$column['Default']); }
                }
                if ($db->query("ALTER TABLE `$table` MODIFY `{$column['Field']}` $definition")===false) { throw new \RuntimeException('UTF-8 upgrade failed'); }
            }
            if ($db->query("ALTER TABLE `$table` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")===false) { throw new \RuntimeException('UTF-8 default upgrade failed'); }
        }
        $table = $db->prefix.'weact_animals';
        foreach ([
            'neuter_status'=>"VARCHAR(16) NOT NULL DEFAULT 'unknown' CHECK (neuter_status IN ('neutered','intact','scheduled','unknown'))",
            'breed_label'=>'VARCHAR(64) NULL','size_label'=>'VARCHAR(64) NULL',
        ] as $name=>$definition) {
            $exists = $db->get_var($db->prepare("SHOW COLUMNS FROM `$table` LIKE %s",$name));
            if (!$exists && $db->query("ALTER TABLE `$table` ADD COLUMN `$name` $definition") === false) {
                throw new \RuntimeException('Schema upgrade failed');
            }
        }
        foreach (['dog'=>'개','cat'=>'고양이','rabbit'=>'토끼','goat'=>'염소'] as $code=>$label) {
            $table=$db->prefix.'weact_species';
            $exists=$db->get_var($db->prepare("SELECT id FROM $table WHERE code=%s",$code));
            $result=$exists?$db->update($table,['label_ko'=>$label],['code'=>$code]):$db->insert($table,['code'=>$code,'label_ko'=>$label]);
            if ($result===false) { throw new \RuntimeException('Species initialization failed'); }
        }
        update_option('weact_schema_version','1.3',false);
    }
}
