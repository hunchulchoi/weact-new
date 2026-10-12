<?php
declare(strict_types=1);
namespace Weact;

final class Policy
{
    public static function isPublic(array $animal): bool
    {
        return ($animal['publication_status'] ?? '') === 'published' &&
            ($animal['protection_status'] ?? '') === 'in_care' && empty($animal['deleted_at']);
    }

    /** Shared membership for public tabs, administrator comparisons and dashboard counts. */
    public static function publicTab(array $animal): ?string
    {
        if(!self::isPublic($animal))return null;
        if(!empty($animal['is_hall_of_fame']))return 'honorary';
        if(($animal['adoption_status']??'')==='adopted')return 'adopted';
        if(($animal['adoption_status']??'')!=='available')return null;
        return ($animal['application_status']??'')==='open'?'available':'preparing';
    }
    public static function publicTabWhere(string $tab,string $alias='a'): string
    {
        if(!in_array($tab,['available','preparing','adopted','honorary'],true) || !preg_match('/^[a-z][a-z0-9_]*$/D',$alias))throw new \DomainException('Invalid public animal tab');
        $where="$alias.publication_status='published' AND $alias.protection_status='in_care' AND $alias.deleted_at IS NULL AND $alias.is_hall_of_fame=".($tab==='honorary'?'1':'0');
        if($tab!=='honorary'){
            $where.=" AND $alias.adoption_status='".($tab==='adopted'?'adopted':'available')."'";
            if($tab!=='adopted')$where.=" AND $alias.application_status".($tab==='available'?"='open'":"<>'open'");
        }
        return $where;
    }

    public static function canRead(string $role, array $animal): bool
    {
        if(!empty($animal['deleted_at']))return false;
        if ($role === 'admin') { return true; }
        if ($role === 'operator') { return ($animal['protection_status'] ?? '') !== 'deceased'; }
        return $role === 'guest' && self::isPublic($animal);
    }

    public static function canApply(array $animal, string $kind): bool
    {
        if (!in_array($kind,['adoption','foster'],true)) { return false; }
        return self::isPublic($animal) && ($animal['adoption_status'] ?? '') === 'available' &&
            ($animal['application_status'] ?? '') === 'open' &&
            Animal::safeUrl($animal[$kind.'_application_url'] ?? null);
    }

    public static function publicProjection(array $animal): array
    {
        if (!self::isPublic($animal)) { throw new \DomainException('Private projection forbidden'); }
        return self::projection($animal);
    }

    public static function previewProjection(string $role,array $animal): array
    {
        if (!in_array($role,['operator','admin'],true) || !self::canRead($role,$animal)) { throw new \DomainException('Preview forbidden'); }
        return self::projection($animal);
    }

    private static function projection(array $animal): array
    {
        $keys = ['public_id','slug','name','species_code','sex','neuter_status','breed_label','size_label',
                 'birth_date','birth_precision','weight_kg','health_text','personality_text','care_notes',
                 'rescue_background','rescue_date','rescue_location','rescue_project','is_hall_of_fame','adoption_status','application_status','adoption_changed_at'];
        $public = array_intersect_key($animal,array_flip($keys));
        $public['can_apply'] = self::canApply($animal,'adoption');
        $public['can_foster'] = self::canApply($animal,'foster');
        if ($public['can_apply']) { $public['adoption_application_url'] = $animal['adoption_application_url']; }
        if ($public['can_foster']) { $public['foster_application_url'] = $animal['foster_application_url']; }
        return $public;
    }
}
