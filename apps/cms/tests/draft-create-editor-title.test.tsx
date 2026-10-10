import {expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {BlogEditor} from '../src/components/blog-editor';
import type {EditorDocument} from '../src/contracts/cms';
it('keeps a 300-character created title editable without the previous 240 limit',()=>{
 const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'가'.repeat(300),status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:true,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p></p>'};
 render(<BlogEditor initialDocument={doc}/>);expect(screen.getByLabelText('제목')).toHaveProperty('maxLength',600);expect(screen.getByLabelText('제목')).toHaveProperty('value',doc.title);
});

it('saves all 300 emoji codepoints without truncation',async()=>{
 const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'🐕'.repeat(300),status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:true,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p></p>'};
 const onSave=vi.fn(async(input)=>({...doc,title:input.title}));render(<BlogEditor initialDocument={doc} onSave={onSave}/>);expect(screen.getByLabelText('제목')).toHaveProperty('value',doc.title);fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));await waitFor(()=>expect(onSave).toHaveBeenCalledOnce());expect(onSave.mock.calls[0]![0].title).toBe(doc.title);
});
it('rejects 301 codepoints before saving and preserves the full invalid input',async()=>{
 const doc:EditorDocument={id:'wp:10',resource:'stories.rescue',source:'wordpress',sourceId:10,publicId:null,title:'원래 제목',status:'draft',category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,version:'sha256:'+'a'.repeat(64),operations:{view:true,create:true,edit:true,delete:false},compatibility:{editable:true,warnings:[]},html:'<p></p>'};
 const onSave=vi.fn(async()=>doc);render(<BlogEditor initialDocument={doc} onSave={onSave}/>);fireEvent.change(screen.getByLabelText('제목'),{target:{value:'a'.repeat(301)}});fireEvent.click(screen.getByRole('button',{name:'임시 저장'}));await screen.findByText('제목은 최대 300자까지 입력할 수 있습니다.');expect(onSave).not.toHaveBeenCalled();expect(screen.getByLabelText('제목')).toHaveProperty('value','a'.repeat(301));
});
