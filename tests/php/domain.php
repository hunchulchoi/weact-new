<?php
declare(strict_types=1);
require __DIR__ . '/../../wp-content/plugins/weact-core/src/Animal.php';
require __DIR__ . '/../../wp-content/plugins/weact-core/src/Policy.php';

use Weact\Animal;
use Weact\Policy;

$assertions = 0;
function equal($actual, $expected, string $message): void {
    global $assertions;
    $assertions++;
    if ($actual !== $expected) {
        throw new RuntimeException($message . ': ' . json_encode([$actual, $expected]));
    }
}
function reject(callable $operation, string $message): void {
    global $assertions;
    $assertions++;
    try { $operation(); } catch (DomainException $e) { return; }
    throw new RuntimeException('Expected rejection: ' . $message);
}
$now = new DateTimeImmutable('2026-10-08T13:00:00Z');
$base = ['name'=>'합성 개체', 'species_code'=>'dog', 'sex'=>'unknown'];
$animal = Animal::normalize($base, $now);
equal($animal['is_hall_of_fame'] ?? null, false, 'Honorary defaults false');
$honorary=Animal::normalize($base+['is_hall_of_fame'=>true],$now);
equal($honorary['is_hall_of_fame'],true,'Honorary boolean retained');
equal($honorary['adoption_status'],'available','Honorary does not infer adoption');
equal($honorary['protection_status'],'in_care','Honorary does not infer death');
foreach([null,0,1,'false','true',[],2] as $bad)reject(fn()=>Animal::normalize($base+['is_hall_of_fame'=>$bad],$now),'Strict honorary boolean');
equal($animal['weight_kg'], null, 'Unknown weight');
equal($animal['birth_date'], null, 'Unknown birthday');
equal($animal['application_status'], 'closed', 'New application closed');
equal(Policy::canRead('guest', $animal), false, 'Draft private');
equal(Policy::canRead('operator', $animal), true, 'Operator reads draft');
reject(fn()=>Animal::normalize($base+['weight_kg'=>0], $now), 'zero weight');
reject(fn()=>Animal::normalize($base+['weight_kg'=>-1], $now), 'negative weight');
reject(fn()=>Animal::normalize($base+['weight_kg'=>'7kg'], $now), 'unnormalized weight');
reject(fn()=>Animal::normalize($base+['birth_date'=>'2026-02-30','birth_precision'=>'exact'], $now), 'invalid date');
reject(fn()=>Animal::normalize($base+['birth_date'=>'2027-01-01','birth_precision'=>'exact'], $now), 'future birth');
reject(fn()=>Animal::normalize($base+['birth_precision'=>'year'], $now), 'precision without birth');
reject(fn()=>Animal::normalize($base+['birth_date'=>'2020-03-02','birth_precision'=>'year'], $now), 'year canonical day');
reject(fn()=>Animal::normalize($base+['adoption_status'=>'under_review'], $now), 'axes independent');
reject(fn()=>Animal::normalize(array_replace($base,['species_code'=>'']), $now), 'species missing');
reject(fn()=>Animal::normalize($base+['health_text'=>['bad']],$now),'Text field must be string');
reject(fn()=>Animal::normalize($base+['breed_label'=>str_repeat('a',65)],$now),'Label bounded to schema');
reject(fn()=>Animal::normalize($base+['health_text'=>str_repeat('a',65536)],$now),'Text bounded to schema bytes');
equal(Animal::normalize($base+['rescue_date'=>'2026-10-09'],new DateTimeImmutable('2026-10-08T16:00:00Z'))['rescue_date'],'2026-10-09','Date validation uses Korea today');
$rabbit = Animal::normalize(['name'=>'합성 토끼','species_code'=>'rabbit'], $now);
equal($rabbit['species_code'], 'rabbit', 'Extensible animal species');
$published = array_replace($animal, ['publication_status'=>'published','application_status'=>'open',
    'adoption_application_url'=>'https://example.org/apply']);
equal(Policy::canRead('guest', $published), true, 'Published public');
equal(Policy::canApply($published, 'adoption'), true, 'Apply eligible');
equal(Policy::canApply(array_replace($published,['application_status'=>'under_review']), 'adoption'), false, 'Review hidden');
equal(Policy::canApply(array_replace($published,['adoption_status'=>'adopted']), 'adoption'), false, 'Adopted hidden');
equal(Policy::canApply($published, 'foster'), false, 'Missing foster route');
equal(Policy::canRead('guest', array_replace($published,['deleted_at'=>'2026-10-08'])), false, 'Deleted private');
reject(fn()=>Animal::normalize($base+['adoption_application_url'=>'javascript:alert(1)'], $now), 'unsafe route');
$dead = array_replace($animal,['protection_status'=>'deceased','publication_status'=>'hidden']);
equal(Policy::canRead('operator', $dead), false, 'Deceased administrator only');
equal(Policy::canRead('admin', $dead), true, 'Administrator reads deceased');
equal(Policy::canRead('unexpected', $published), false, 'Unknown role fail closed');
reject(fn()=>Animal::transition($published, ['protection_status'=>'deceased'], 'operator', '사망', $now), 'Operator cannot mark death');
$change = Animal::transition($published, ['protection_status'=>'deceased'], 'admin', '사망 기록', $now);
equal($change['animal']['publication_status'], 'hidden', 'Death hides publication');
equal($change['animal']['application_status'], 'closed', 'Death closes applications');
equal(count($change['events']), 3, 'Each changed axis audited');
equal($change['animal']['protection_changed_at'], '2026-10-08 13:00:00.000000', 'UTC timestamp');
equal(Animal::transition($animal, ['adoption_status'=>'available'], 'operator', '동일 상태', $now)['events'], [], 'No-op preserves timestamp');
reject(fn()=>Animal::transition($animal, ['adoption_status'=>'adopted'], 'guest', 'unauthorized', $now), 'Guest mutation');
reject(fn()=>Animal::transition($animal, ['adoption_status'=>'adopted'], 'operator', '', $now), 'Change needs reason');
reject(fn()=>Animal::transition($animal, ['adoption_status'=>'adopted'], 'operator', str_repeat('a',501), $now), 'Reason bounded to schema');
reject(fn()=>Animal::transition($animal, ['name'=>'bypass'], 'operator', 'invalid axis', $now), 'Transition fields limited');
$birthday = Animal::normalize($base+['birth_date'=>'2020-10-09','birth_precision'=>'exact'], $now);
equal(Animal::ageMonths($birthday, $now), 71, 'Birthday boundary');
$leap = Animal::normalize($base+['birth_date'=>'2024-02-29','birth_precision'=>'exact'], $now);
equal(Animal::ageMonths($leap,new DateTimeImmutable('2025-02-28T00:00:00Z')), 11, 'Leap boundary');
equal(Animal::ageMonths($animal,$now), null, 'Unknown age stays unknown');
$honoraryPublic=array_replace($published,['is_hall_of_fame'=>true]);
equal(Policy::canApply($honoraryPublic,'adoption'),true,'Explicit axes decide application');
equal(Policy::publicProjection($honoraryPublic)['is_hall_of_fame']??null,true,'Public honorary flag');
$result = Policy::publicProjection($published);
equal(isset($result['actor_ref']), false, 'No actor info');
equal(isset($result['version']), false, 'Internal version omitted');
equal($result['can_apply'], true, 'Public eligibility');
reject(fn()=>Policy::publicProjection($dead), 'No private projection');
echo "$assertions domain assertions passed\n";
