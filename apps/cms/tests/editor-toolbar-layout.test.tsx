import {describe,expect,it} from 'vitest';
import {render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {BlogEditor} from '../src/components/blog-editor';
import type {EditorDocument} from '../src/contracts/cms';
const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,edit:true,create:false,delete:false},compatibility:{editable:true,warnings:[]},html:'<p>기존 본문</p>'};
describe('compact fixed editing tools',()=>{
 it('keeps document information and card form outside the fixed menu',async()=>{
  render(<BlogEditor initialDocument={doc}/>);expect(screen.getByRole('toolbar',{name:'문서 정보'}).closest('.be-sticky')).toBeNull();expect(screen.getByRole('toolbar',{name:'서식 도구'}).closest('.be-sticky')).not.toBeNull();
  await waitFor(()=>expect(screen.getByRole('button',{name:'링크 카드'})).toHaveProperty('disabled',false));await userEvent.click(screen.getByRole('button',{name:'링크 카드'}));expect(screen.getByRole('dialog',{name:'링크 카드 삽입'}).closest('.be-sticky')).toBeNull();expect(screen.getByRole('dialog',{name:'링크 카드 삽입'}).querySelector('input')).toBeTruthy();
 });
});
