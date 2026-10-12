import {expect,it} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {LegacyFeaturedPhoto} from '@/components/LegacyFeaturedPhoto';
it('shows the native imported image without requiring a WordPress featured-media receipt',()=>{render(<LegacyFeaturedPhoto resource="stories.rescue" id="legacy:7f2c1dd0-ee14-4f91-86b9-e403868d0579" title="경북 산청, 의성 구조 소식"/>);const image=screen.getByRole('img');expect(image.getAttribute('src')).toBe('/api/cms/grid-thumbnail?resource=stories.rescue&id=legacy%3A7f2c1dd0-ee14-4f91-86b9-e403868d0579');expect(image.getAttribute('alt')).toContain('경북 산청, 의성 구조 소식');fireEvent.error(image);expect(screen.queryByRole('img')).toBeNull();expect(screen.getByText('등록된 대표 사진을 불러올 수 없습니다.')).toBeTruthy();});

import {BlogEditor} from '@/components/blog-editor';
import type {EditorDocument} from '@/contracts/cms';
import {restoreLegacyStoryParagraphs} from '@/server/legacy-story-paragraphs';
import fixture from './fixtures/legacy-story-flat-body.json';
it('renders the recovered paragraphs and native representative image inside the real editor',async()=>{
 const doc:EditorDocument={id:'legacy:7f2c1dd0-ee14-4f91-86b9-e403868d0579',publicId:'7f2c1dd0-ee14-4f91-86b9-e403868d0579',source:'domain',sourceId:null,resource:'stories.rescue',title:'경북 산청, 의성 구조 소식',status:'publish',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:false,edit:true,delete:false},compatibility:{editable:true,warnings:[]},editingScope:'save-only',html:restoreLegacyStoryParagraphs(fixture.html,fixture.sourceUrl)};
 render(<BlogEditor initialDocument={doc}/>);await waitFor(()=>expect(document.querySelectorAll('.ProseMirror > p')).toHaveLength(5));expect(screen.getByRole('region',{name:'대표 사진'}).querySelector('img')?.getAttribute('src')).toContain('/api/cms/grid-thumbnail?');expect(screen.queryByText('선택한 대표 사진이 없습니다.')).toBeNull();
});
