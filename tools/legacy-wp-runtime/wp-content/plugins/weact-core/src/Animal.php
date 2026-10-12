<?php
declare(strict_types=1);
namespace Weact;

final class Animal
{
    public const AXES = [
        'protection_status' => ['in_care','deceased'],
        'adoption_status' => ['available','adopted'],
        'application_status' => ['open','under_review','closed'],
        'publication_status' => ['draft','published','hidden','archived'],
    ];

    public static function normalize(array $input, \DateTimeImmutable $now): array
    {
        $defaults = [
            'public_id'=>null,'slug'=>null,'name'=>'','species_code'=>'','sex'=>'unknown',
            'neuter_status'=>'unknown','breed_label'=>null,'size_label'=>null,
            'birth_date'=>null,'birth_precision'=>'unknown',
            'age_observed_months'=>null,'age_observed_on'=>null,
            'weight_kg'=>null,'weight_measured_on'=>null,
            'health_text'=>null,'personality_text'=>null,'care_notes'=>null,
            'rescue_background'=>null,'rescue_date'=>null,'rescue_location'=>null,'rescue_project'=>null,
            'protection_status'=>'in_care','adoption_status'=>'available','application_status'=>'closed',
            'publication_status'=>'draft','is_hall_of_fame'=>false,'adoption_application_url'=>null,'foster_application_url'=>null,
            'protection_changed_at'=>null,'adoption_changed_at'=>null,
            'application_changed_at'=>null,'publication_changed_at'=>null,
            'deleted_at'=>null,'version'=>1,
        ];
        $data = array_replace($defaults, array_intersect_key($input, $defaults));
        foreach (['name','species_code'] as $key) {
            if (!is_string($data[$key]) || trim($data[$key]) === '') {
                throw new \DomainException("$key is required");
            }
            $data[$key] = trim($data[$key]);
        }
        if (mb_strlen($data['name']) > 120 || !preg_match('/^[a-z][a-z0-9_-]{0,31}$/D', $data['species_code'])) {
            throw new \DomainException('Invalid name/species');
        }
        foreach (['breed_label'=>64,'size_label'=>64,'rescue_location'=>255,'rescue_project'=>191] as $key=>$max) {
            if ($data[$key]!==null && (!is_string($data[$key]) || mb_strlen($data[$key])>$max)) {
                throw new \DomainException('Invalid '.$key);
            }
        }
        foreach (['health_text','personality_text','care_notes','rescue_background','adoption_application_url','foster_application_url'] as $key) {
            if ($data[$key]!==null && (!is_string($data[$key]) || strlen($data[$key])>65535)) {
                throw new \DomainException('Invalid '.$key);
            }
        }
        if (!is_bool($data['is_hall_of_fame'])) { throw new \DomainException('Invalid is_hall_of_fame'); }
        self::oneOf($data['sex'], ['male','female','unknown'], 'sex');
        self::oneOf($data['neuter_status'], ['neutered','intact','scheduled','unknown'], 'neuter_status');
        foreach (self::AXES as $key=>$values) { self::oneOf($data[$key], $values, $key); }
        self::oneOf($data['birth_precision'], ['exact','month','year','estimated','unknown'], 'birth_precision');
        foreach (['birth_date','age_observed_on','weight_measured_on','rescue_date'] as $key) {
            if ($data[$key] !== null) { self::date($data[$key], $key, $now); }
        }
        if (($data['birth_date'] === null) !== ($data['birth_precision'] === 'unknown')) {
            throw new \DomainException('Birthday precision requires birthday');
        }
        if ($data['birth_date'] !== null &&
            (($data['birth_precision'] === 'year' && substr($data['birth_date'],5) !== '01-01') ||
             ($data['birth_precision'] === 'month' && substr($data['birth_date'],8) !== '01'))) {
            throw new \DomainException('Partial birthday must use canonical first day');
        }
        if (($data['age_observed_months'] === null) !== ($data['age_observed_on'] === null)) {
            throw new \DomainException('Observed age requires observation date');
        }
        if ($data['age_observed_months'] !== null &&
            (!is_int($data['age_observed_months']) || $data['age_observed_months'] < 0 || $data['age_observed_months'] > 65535)) {
            throw new \DomainException('Invalid observed age');
        }
        if ($data['weight_kg'] !== null) {
            if (!is_numeric($data['weight_kg']) || !is_finite((float)$data['weight_kg']) ||
                (float)$data['weight_kg'] <= 0 || (float)$data['weight_kg'] > 999.999) {
                throw new \DomainException('Weight must be positive kg');
            }
            $data['weight_kg'] = round((float)$data['weight_kg'],3);
            if ($data['weight_kg']<=0) { throw new \DomainException('Weight must remain positive at stored precision'); }
        }
        foreach (['adoption_application_url','foster_application_url'] as $key) {
            if ($data[$key] !== null && !self::safeUrl($data[$key])) {
                throw new \DomainException('Application URL must use HTTPS');
            }
        }
        if ($data['protection_status'] === 'deceased' && $data['publication_status'] === 'published') {
            throw new \DomainException('Deceased animals cannot be published');
        }
        return $data;
    }

    public static function safeUrl($url): bool
    {
        if (!is_string($url) || !filter_var($url, FILTER_VALIDATE_URL)) { return false; }
        $parts = parse_url($url);
        return ($parts['scheme'] ?? '') === 'https' && !isset($parts['user']) && !isset($parts['pass']);
    }

    private static function oneOf($value, array $values, string $key): void
    {
        if (!in_array($value,$values,true)) { throw new \DomainException("Invalid $key"); }
    }

    private static function date($value, string $key, \DateTimeImmutable $now): void
    {
        if (!is_string($value)) { throw new \DomainException("Invalid $key"); }
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('UTC'));
        if (!$date || $date->format('Y-m-d') !== $value || $value > $now->setTimezone(new \DateTimeZone('Asia/Seoul'))->format('Y-m-d')) {
            throw new \DomainException("Invalid or future $key");
        }
    }

    public static function transition(array $old, array $changes, string $role, string $reason, \DateTimeImmutable $now): array
    {
        if (!in_array($role,['operator','admin'],true) || !Policy::canRead($role,$old)) {
            throw new \DomainException('State mutation forbidden');
        }
        if (mb_strlen($reason)>500) { throw new \DomainException('State change reason must be at most 500 characters'); }
        if (array_diff(array_keys($changes),array_keys(self::AXES))) {
            throw new \DomainException('Only state axes may be changed');
        }
        if (($changes['protection_status'] ?? $old['protection_status']) === 'deceased' && $role !== 'admin') {
            throw new \DomainException('Death requires administrator');
        }
        $next = array_replace($old,$changes);
        if ($next['protection_status'] === 'deceased') {
            $next['publication_status'] = 'hidden';
            $next['application_status'] = 'closed';
        }
        if ($next['adoption_status'] === 'adopted') { $next['application_status'] = 'closed'; }
        $next = self::normalize($next,$now);
        $events = [];
        $timestamp = $now->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s.u');
        foreach (self::AXES as $key=>$values) {
            if ($old[$key] === $next[$key]) { continue; }
            if (trim($reason) === '') { throw new \DomainException('State change reason required'); }
            $axis = substr($key,0,-7);
            $next[$axis.'_changed_at'] = $timestamp;
            $events[] = ['axis'=>$axis,'old_value'=>$old[$key],'new_value'=>$next[$key],
                         'reason'=>trim($reason),'occurred_at'=>$timestamp];
        }
        $next['version'] = (int)$old['version'] + ($events ? 1 : 0);
        return ['animal'=>$next,'events'=>$events];
    }

    public static function ageMonths(array $animal, \DateTimeImmutable $now): ?int
    {
        $today = $now->setTimezone(new \DateTimeZone('Asia/Seoul'))->format('Y-m-d');
        if ($animal['birth_date'] !== null) {
            $birth = new \DateTimeImmutable($animal['birth_date'],new \DateTimeZone('Asia/Seoul'));
            $diff = $birth->diff(new \DateTimeImmutable($today,new \DateTimeZone('Asia/Seoul')));
            return $diff->invert ? null : $diff->y*12+$diff->m;
        }
        if ($animal['age_observed_months'] !== null && $animal['age_observed_on'] !== null) {
            $diff = (new \DateTimeImmutable($animal['age_observed_on']))->diff(new \DateTimeImmutable($today));
            return $diff->invert ? null : (int)$animal['age_observed_months']+$diff->y*12+$diff->m;
        }
        return null;
    }
}
