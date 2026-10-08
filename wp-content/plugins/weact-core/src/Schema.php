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
            $db->query($db->prepare("INSERT INTO {$db->prefix}weact_species(code,label_ko) VALUES (%s,%s) "
                                   ."ON DUPLICATE KEY UPDATE label_ko=VALUES(label_ko)",$code,$label));
        }
        update_option('weact_schema_version','1.1',false);
    }
}
