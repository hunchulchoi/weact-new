'use strict';
const assert = require('node:assert/strict');
const ui = require('../wp-content/plugins/weact-core/assets/client-workspace.js');
const core = require('../wp-content/plugins/weact-core/assets/vendor/tanstack-table-core.js');
const home = 'https://weact-new.devfor.link/';
const row = {id:9,title:'<img src=x onerror=evil()> 제목',label:'구조 소식',status:'publish',modified_at:'2026-10-09 10:00:00',author:'작성자',edit_url:home+'wp-admin/post.php?post=9&action=edit',public_url:home+'?content=66b68cf5-dff0-4cfe-a32d-6df0c2232458',actions:{edit:true,view:true}};
assert.equal(ui.safeUrl('javascript:evil()', home), null);
assert.equal(ui.safeUrl('https://evil.test/', home), null);
assert.equal(ui.safeUrl('https://user@weact-new.devfor.link/', home), null);
assert.equal(ui.safeUrl(home+'wp-admin/post.php?post=9&action=edit', home), row.edit_url);
const resources = [
 {id:'home',label:'홈',type:'landing',public_url:home,operations:{view:true,edit:false}},
 {id:'about',label:'위액트 소개',type:'page',public_url:home+'?view=about',edit_url:row.edit_url,operations:{view:true,edit:true}},
 {id:'stories.rescue',label:'구조 소식',type:'collection',tab:'rescue',public_url:home+'?view=stories&tab=rescue',operations:{view:true,create:true,edit:true}},
 {id:'stories.press',label:'언론 보도',type:'collection',operations:{view:false,edit:true}},
 {id:'stories.all',label:'전체',type:'collection',operations:{view:true}},
 {id:'adopt',label:'입양하기',type:'animals',operations:{view:'true'}},
];
assert.deepEqual(ui.normalizeResources(resources,home).map(r=>r.id),['home','about','stories.rescue']);
assert.equal(ui.normalizeResources(resources,home)[0].operations.create,false);
assert.deepEqual(ui.normalizeResources([resources[1],resources[1]],home),[]);
assert.deepEqual(ui.normalizeItems({items:[row],total:1,page:1,per_page:24,has_more:false},home).items.map(r=>r.id),[9]);
assert.throws(()=>ui.normalizeItems({items:[row,row],total:2,page:1,per_page:24},home));
assert.throws(()=>ui.normalizeItems({items:[{...row,id:0}],total:1,page:1,per_page:24},home));
assert.throws(()=>ui.normalizeItems({items:'bad'},home));
const readOnly=ui.normalizeItems({items:[{...row,actions:{edit:false,view:true}}],total:1,page:1,per_page:24},home).items[0];
assert.equal(readOnly.edit_url,null);
assert.equal(readOnly.public_url,row.public_url);
const parsed=ui.readState(home+'wp-admin/admin.php?page=weact-workspace&cw_resource=stories.rescue&cw_q=구조&cw_status=publish&cw_sort=title_asc&cw_page=3');
assert.deepEqual(parsed,{resource:'stories.rescue',q:'구조',status:'publish',sort:'title_asc',page:3,protection:'',adoption:'',application:'',publicTab:''});
assert.equal(ui.readState(home+'?cw_resource=stories.all&cw_page=-1').resource,'');
assert.equal(ui.readState(home+'?cw_page=999999').page,1);
const table=ui.createGrid(core,[row,{...row,id:11,title:'두 번째'}],{page:3,per_page:24,total:61});
assert.deepEqual(table.getRowModel().rows.map(r=>r.id),['9','11']);
assert.equal(table.options.manualPagination,true);
assert.equal(table.options.manualSorting,true);
assert.equal(table.options.manualFiltering,true);
assert.equal(table.getState().pagination.pageIndex,2);
assert.deepEqual(table.getState().sorting,[{id:'modified_at',desc:true}]);
assert.equal(table.getPageCount(),3);
assert.deepEqual(table.getHeaderGroups()[0].headers.map(h=>h.column.id),['title','label','status','modified_at','actions']);
assert.equal(table.getRowModel().rows[0].getValue('title'),row.title);
const animal={...row,id:'00000000-0000-4000-8000-000000000015',title:'온유',status:'published',protection_status:'in_care',adoption_status:'available',application_status:'open'};
assert.equal(ui.normalizeItems({items:[animal],total:1,page:1,per_page:24},home).items[0].adoption_status,'available');
const animalGrid=ui.createGrid(core,[animal],{page:1,per_page:24,total:1,resource_type:'animals'});
assert.deepEqual(animalGrid.getHeaderGroups()[0].headers.map(h=>h.column.id),['title','label','protection_status','adoption_status','application_status','status','modified_at','actions']);
assert.equal(animalGrid.getRowModel().rows[0].id,animal.id);
assert.equal(ui.readState(home+'?cw_resource=adopt&cw_adoption=adopted&cw_sort=title_asc').adoption,'adopted');
assert.equal(ui.readState(home+'?cw_resource=adopt&cw_adoption=forged&cw_sort=title_asc').adoption,'');
assert.equal(ui.readState(home+'?cw_resource=adopt&cw_sort=title_asc').sort,'modified_desc');
assert.equal(ui.readState(home+'?cw_resource=adopt&cw_public_tab=available').publicTab,'available');
assert.equal(ui.readState(home+'?cw_resource=adopt&cw_public_tab=available').sort,'title_asc');
assert.equal(ui.readState(home+'?cw_resource=adopt&cw_public_tab=forged').publicTab,'');
console.log('Client workspace: scoped resources, explicit permission booleans, safe links, stable IDs, URL state, actual TanStack manual grid passed');
