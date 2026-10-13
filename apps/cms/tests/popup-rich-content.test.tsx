import {describe,it,expect} from 'vitest';
import {render,screen} from '@testing-library/react';
import {sanitizePopupHtml,popupHtmlImages} from '@/lib/popup-rich-html';
import {PopupRichBody} from '@/components/PopupRichBody';
import {popupInputValue} from '@/server/popup-input';
const id='e1421946-9047-4c01-b648-994433365967',sha='a'.repeat(64),src=`/api/cms/popup-media/${id}?variant=detail_960&sha=${sha}`;
describe('popup rich content',()=>{
 it('preserves editor text, formatting and owned images while removing scripts, event handlers and external images',()=>{
  const html=sanitizePopupHtml(`<h2>안내</h2><p style="text-align:center;color:red"><strong>본문</strong></p><script>alert(1)</script><img src="${src}" alt="구조 현장" onerror="alert(2)"><img src="https://evil/image.png"><a href="javascript:alert(3)">링크</a>`);
  expect(html).toContain('<strong>본문</strong>');expect(html).toContain('text-align:center');expect(html).not.toMatch(/script|onerror|javascript:|evil|color:red/);expect(popupHtmlImages(html)).toEqual([{assetId:id,variant:'detail_960',sha,src}]);
 });
 it('sanitizes submitted HTML at the server input boundary without interpreting existing plain copy',()=>{
  const base={id:null,version:null,mutationId:id,title:'안내',message:'<script>일반 텍스트</script>',startsAt:null,endsAt:null,buttonLabel:null,buttonUrl:null,publication:'draft'};
  const saved=popupInputValue({...base,bodyHtml:'<p onclick="evil()">안내</p><script>evil()</script>'});expect(saved.message).toBe(base.message);expect(saved.bodyHtml).toBe('<p>안내</p>');expect(popupInputValue(base)).not.toHaveProperty('bodyHtml');
 });
 it('renders private editor preview and public images as escaped React nodes',()=>{
  render(<PopupRichBody html={`<p><strong>안내</strong></p><img src="${src.replace('/api/cms/popup-media/','/public/popup-photos/').replace('&','&amp;')}" alt="팝업 사진" onerror="evil()"><script>evil()</script><iframe src="https://evil"></iframe>`}/>);
  expect(screen.getByText('안내').tagName).toBe('STRONG');expect(screen.getByRole('img',{name:'팝업 사진'}).getAttribute('src')).toContain('/public/popup-photos/');expect(document.querySelector('img')?.hasAttribute('onerror')).toBe(false);expect(document.querySelector('script,iframe')).toBeNull();
 });
 it('bounds large HTML and rejects unknown input fields',()=>{expect(()=>sanitizePopupHtml('x'.repeat(65537))).toThrow();expect(()=>popupInputValue({bodyHtml:'<p>x</p>',admin:true})).toThrow();});
 it('rejects more than twenty body photos before storage',()=>{const base={id:null,version:null,mutationId:id,title:'안내',message:'사진 안내',startsAt:null,endsAt:null,buttonLabel:null,buttonUrl:null,publication:'draft'};expect(()=>popupInputValue({...base,bodyHtml:`<img src="${src}">`.repeat(21)})).toThrow();});
});
