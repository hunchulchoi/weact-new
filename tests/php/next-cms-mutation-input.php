<?php
declare(strict_types=1);
class WP_Error {
    public function __construct(public string $code, public string $message, public array $data = []) {}
}
$checks = 0;
function check(bool $ok, string $label): void
{
    $GLOBALS['checks']++;
    if (!$ok) {
        throw new RuntimeException($label);
    }
}
function reject(array $input, string $label): void
{
    $result = Weact\CmsMutationInput::validate($input);
    check($result instanceof WP_Error && $result->code === 'INVALID_REQUEST' && ($result->data['status'] ?? null) === 400, $label);
}
require __DIR__.'/../../wp-content/plugins/weact-core/src/CmsMutationInput.php';

$base = [
    'id' => 'wp:10',
    'resource' => 'stories.rescue',
    'version' => 'sha256:'.str_repeat('a', 64),
    'title' => '구조 소식',
    'html' => '<p>원문</p>',
    'category' => 'rescue',
    'intent' => 'draft',
];

$ok = Weact\CmsMutationInput::validate($base);
check(is_array($ok) && $ok['id'] === 'wp:10' && $ok['html'] === '<p>원문</p>' && $ok['title'] === '구조 소식', 'valid story draft accepted');

$emptyHtml = Weact\CmsMutationInput::validate(array_replace($base, ['html' => '']));
check(is_array($emptyHtml) && $emptyHtml['html'] === '', 'empty HTML is legitimate');

$spaced = Weact\CmsMutationInput::validate(array_replace($base, ['html' => "  \n<p>x</p>\t"]));
check(is_array($spaced) && $spaced['html'] === "  \n<p>x</p>\t", 'html bytes preserved without trim');

$trimTitle = Weact\CmsMutationInput::validate(array_replace($base, ['title' => "  제목  "]));
check(is_array($trimTitle) && $trimTitle['title'] === '제목', 'title trimmed');

$page = Weact\CmsMutationInput::validate(array_replace($base, [
    'resource' => 'about', 'category' => null, 'intent' => 'save',
]));
check(is_array($page) && $page['category'] === null && $page['resource'] === 'about', 'page category null');

$withMutation = Weact\CmsMutationInput::validate($base + [
    'mutationId' => 'e1421946-9047-4c01-b648-994433365967',
]);
check(is_array($withMutation) && $withMutation['mutationId'] === 'e1421946-9047-4c01-b648-994433365967', 'optional mutationId UUID');

foreach (['publish', 'save', 'draft'] as $intent) {
    check(is_array(Weact\CmsMutationInput::validate(array_replace($base, ['intent' => $intent]))), 'intent '.$intent);
}

reject(array_replace($base, ['status' => 'publish']), 'forged status rejected');
reject($base + ['actor' => 1], 'forged actor rejected');
reject($base + ['source' => 'wordpress'], 'forged source rejected');
reject($base + ['password' => 'x'], 'forged password rejected');
reject($base + ['publication' => 'public'], 'forged publication rejected');
reject(['title' => 'only'], 'missing exact keys rejected');
reject(array_replace($base, ['id' => 'wp:0']), 'non-positive id rejected');
reject(array_replace($base, ['id' => 'wp:01']), 'leading zero id rejected');
reject(array_replace($base, ['id' => '10']), 'bare native id rejected');
reject(array_replace($base, ['id' => 'wp:9007199254740992']), 'above max safe integer rejected');
reject(array_replace($base, ['resource' => 'home']), 'unsupported resource rejected');
reject(array_replace($base, ['resource' => 'adopt']), 'adopt resource rejected');
reject(array_replace($base, ['version' => 'sha256:'.str_repeat('A', 64)]), 'uppercase version hex rejected');
reject(array_replace($base, ['version' => str_repeat('a', 64)]), 'version missing sha256 prefix rejected');
reject(array_replace($base, ['title' => '   ']), 'blank title rejected');
reject(array_replace($base, ['title' => str_repeat('가', 301)]), 'title over 300 chars rejected');
reject(array_replace($base, ['title' => str_repeat('a', 1201)]), 'title over 1200 bytes rejected');
reject(array_replace($base, ['html' => "\xC3\x28"]), 'invalid UTF-8 html rejected');
reject(array_replace($base, ['html' => str_repeat('a', 2 * 1024 * 1024 + 1)]), 'html over 2MiB rejected');
reject(array_replace($base, ['category' => 'press']), 'category move rejected');
reject(array_replace($base, ['resource' => 'about', 'category' => 'rescue']), 'page with story category rejected');
reject(array_replace($base, ['resource' => 'stories.intro', 'category' => 'rescue']), 'stories.intro category must be null');
reject(array_replace($base, ['intent' => ' ent']), 'intent enum rejected');
reject(array_replace($base, ['mutationId' => 'not-a-uuid']), 'bad mutationId rejected');
reject(array_merge($base, ['mutationId' => 'e1421946-9047-4c01-b648-994433365967', 'extra' => 1]), 'unknown key with mutationId rejected');

$featured=['resource'=>$base['resource'],'id'=>$base['id'],'attachment'=>3,'uuid'=>'a1421946-9047-4c01-b648-994433365967','version'=>1,'sha'=>str_repeat('a',64),'variant'=>'detail_960'];
check(is_array(Weact\CmsMutationInput::validate($base+['featuredMedia'=>$featured])),'exact featured identity accepted');
check(array_key_exists('featuredMedia',Weact\CmsMutationInput::validate($base+['featuredMedia'=>null])),'explicit null clear preserved');
foreach([array_replace($featured,['id'=>'wp:11']),array_replace($featured,['resource'=>'stories.press']),array_replace($featured,['variant'=>'card_320']),array_replace($featured,['attachment'=>'3']),array_replace($featured,['sha'=>str_repeat('A',64)]),$featured+['url'=>'private']]as$bad)reject($base+['featuredMedia'=>$bad],'invalid featured identity');
check(is_array(Weact\CmsMutationInput::validate(array_replace($base,['intent'=>'unpublish']))),'explicit withdrawal intent accepted');
echo 'Next CMS mutation input '.$checks." assertions passed\n";
