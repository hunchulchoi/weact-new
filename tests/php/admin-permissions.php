<?php
declare(strict_types=1);
require __DIR__.'/../../wp-content/plugins/weact-core/src/Admin.php';
use Weact\Admin;
$n=0;
function ops_assert($truth,$message){global $n;$n++;if(!$truth)throw new RuntimeException($message);}

// Existing roles keep the full UI (defaults preserve current contract)
$full=Admin::markup('operator');
ops_assert(str_contains($full,'id="wa-new"'),'Operator keeps register button');
ops_assert(str_contains($full,'id="wa-files"') && str_contains($full,'id="wa-gallery"'),'Operator keeps media fieldset');
ops_assert(str_contains($full,'name="publication_status"'),'Operator keeps state selects');
ops_assert(str_contains($full,'id="wa-draft"') && str_contains($full,'id="wa-preview"'),'Operator keeps draft/preview');

// Full client permissions == current simple UI
$client=Admin::markup('operator',true,['view'=>true,'create'=>true,'edit'=>true,'delete'=>false]);
ops_assert(str_contains($client,'id="wa-new"'),'Create-capable client keeps register button');
ops_assert(str_contains($client,'id="wa-files"'),'Edit-capable client keeps media fieldset');
ops_assert(str_contains($client,'name="publication_status"'),'Edit-capable client keeps state selects');

// Create-only client: registration without media/state mutation
$createOnly=Admin::markup('operator',true,['view'=>true,'create'=>true,'edit'=>false,'delete'=>false]);
ops_assert(str_contains($createOnly,'id="wa-new"'),'Create-only client sees register button');
ops_assert(!str_contains($createOnly,'id="wa-files"'),'Create-only client gets no media upload');
ops_assert(!str_contains($createOnly,'id="wa-gallery-save"'),'Create-only client gets no gallery mutation');
ops_assert(!str_contains($createOnly,'<select id="weact-protection_status"'),'Create-only client gets no state select');
ops_assert(!str_contains($createOnly,'<select id="weact-publication_status"'),'Create-only client gets no publication select');
ops_assert(str_contains($createOnly,'id="weact-protection_status"'),'Create flow still carries state defaults');
ops_assert(str_contains($createOnly,'id="wa-save"'),'Create-only client keeps a submit action');
ops_assert(!str_contains($createOnly,'id="wa-draft"') && !str_contains($createOnly,'id="wa-preview"'),'Create-only client gets no draft/preview mutations');
ops_assert(str_contains($createOnly,'등록'),'Create submit reads as registration');

// Edit-only client: no create affordance, full edit affordances
$editOnly=Admin::markup('operator',true,['view'=>true,'create'=>false,'edit'=>true,'delete'=>false]);
ops_assert(!str_contains($editOnly,'id="wa-new"'),'Edit-only client sees no register button');
ops_assert(str_contains($editOnly,'id="wa-files"'),'Edit-capable client keeps media fieldset');
ops_assert(str_contains($editOnly,'name="publication_status"'),'Edit-capable client keeps publication select');

// View-only client: list access only, no mutation affordances anywhere
$viewOnly=Admin::markup('operator',true,['view'=>true,'create'=>false,'edit'=>false,'delete'=>false]);
ops_assert(!str_contains($viewOnly,'id="wa-new"'),'View-only client sees no register button');
ops_assert(!str_contains($viewOnly,'id="wa-files"'),'View-only client gets no media upload');
ops_assert(!str_contains($viewOnly,'id="wa-save"'),'View-only client gets no save action');
ops_assert(str_contains($viewOnly,'id="wa-records"'),'View-only client keeps the list');

// Public-scope selector present for every permitted role set
foreach([Admin::markup('operator'),Admin::markup('operator',true,['view'=>true,'create'=>true,'edit'=>true,'delete'=>false])] as$scopeHtml){
    ops_assert(str_contains($scopeHtml,'id="wa-public-tab"'),'List has public-scope selector');
    ops_assert(str_contains($scopeHtml,'value="available"') && str_contains($scopeHtml,'value="honorary"'),'Selector offers public tabs');
    ops_assert(str_contains($scopeHtml,'관리 전체'),'Selector explains manage-all scope');
    ops_assert(str_contains($scopeHtml,'공개 화면'),'Selector labelled by public screen');
}

// No operations at all: forbidden
try{Admin::markup('operator',true,['view'=>false,'create'=>false,'edit'=>false,'delete'=>false]);throw new RuntimeException('Empty operations allowed');}catch(DomainException $expected){$n++;}

// Unknown ops keys are ignored; role gate unchanged
try{Admin::markup('guest',false,['view'=>true,'create'=>true,'edit'=>true]);throw new RuntimeException('Guest admin access');}catch(DomainException $expected){$n++;}

echo "$n admin permission assertions passed\n";
