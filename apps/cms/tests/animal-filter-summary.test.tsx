import {describe,it,expect,vi} from 'vitest';
import {fireEvent,render,screen,within} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AnimalFilterSummary} from '../src/components/AnimalFilterSummary';
import {EMPTY_ANIMAL_FILTERS,type DomainAnimalFilters} from '../src/contracts/domain-animals';

const all:DomainAnimalFilters={q:' 하늘 ',offset:48,protection:'in_care',adoption:'available',application:'under_review',publication:'hidden',publicTab:'preparing'};
describe('applied animal filter controls',()=>{
 it('does not confuse pagination with an active search condition',()=>{render(<AnimalFilterSummary filters={{...EMPTY_ANIMAL_FILTERS,offset:48}} onChange={vi.fn()}/>);expect(screen.queryByRole('region',{name:'적용된 검색 조건'})).toBeNull();});
 it('shows all six applied conditions in stable order without querying or inventing a combined state',()=>{
  const fetcher=vi.spyOn(globalThis,'fetch');render(<AnimalFilterSummary filters={all} onChange={vi.fn()}/>);
  const region=screen.getByRole('region',{name:'적용된 검색 조건'});
  expect(within(region).getAllByRole('button').map(button=>button.getAttribute('aria-label')??button.textContent)).toEqual(['이름 검색 조건 해제','보호 상태 조건 해제','입양 상태 조건 해제','입양 신청 상태 조건 해제','공개 상태 조건 해제','공개 목록 조건 해제','조건 모두 해제']);
  expect(region.textContent).toContain('이름 검색: “ 하늘 ”');expect(region.textContent).toContain('입양 신청 상태: 심사 중');expect(region.textContent).toContain('공개 목록: 입양 준비 중');expect(fetcher).not.toHaveBeenCalled();
 });
 it.each([
  ['q','이름 검색'],['protection','보호 상태'],['adoption','입양 상태'],['application','입양 신청 상태'],['publication','공개 상태'],['publicTab','공개 목록'],
 ] as const)('clears only %s and resets offset while preserving every other condition', (key,label)=>{
  const frozen=Object.freeze({...all}),changed=vi.fn();render(<AnimalFilterSummary filters={frozen} onChange={changed}/>);
  fireEvent.click(screen.getByRole('button',{name:label+' 조건 해제'}));expect(changed).toHaveBeenCalledOnce();expect(changed).toHaveBeenCalledWith({...all,[key]:'',offset:0},key);expect(frozen).toEqual(all);
 });
 it('clears all conditions explicitly without mutating the caller',()=>{const changed=vi.fn();render(<AnimalFilterSummary filters={all} onChange={changed}/>);fireEvent.click(screen.getByRole('button',{name:'조건 모두 해제'}));expect(changed).toHaveBeenCalledWith({...EMPTY_ANIMAL_FILTERS},null);expect(all.offset).toBe(48);});
 it('uses the latest filters and callback after an owner rerender',()=>{const old=vi.fn(),fresh=vi.fn(),view=render(<AnimalFilterSummary filters={all} onChange={old}/>);view.rerender(<AnimalFilterSummary filters={{...all,q:'바다',publication:'published'}} onChange={fresh}/>);fireEvent.click(screen.getByRole('button',{name:'공개 상태 조건 해제'}));expect(old).not.toHaveBeenCalled();expect(fresh).toHaveBeenCalledWith({...all,q:'바다',publication:'',offset:0},'publication');});
 it('disables every operation while the containing workspace is blocked',()=>{const changed=vi.fn();render(<AnimalFilterSummary filters={all} onChange={changed} disabled/>);for(const button of screen.getAllByRole('button')){expect(button).toHaveProperty('disabled',true);fireEvent.click(button);}expect(changed).not.toHaveBeenCalled();});
 it.each([
  {...all,publication:'invented'}, {...all,q:'bad\nquery'}, {...all,offset:1}, {...all,actor:'private-actor'}, {...all,q:'\ud800'},
 ])('does not expose controls for invalid navigation props',filters=>{const changed=vi.fn();render(<AnimalFilterSummary filters={filters as DomainAnimalFilters} onChange={changed}/>);expect(screen.queryByRole('region')).toBeNull();expect(changed).not.toHaveBeenCalled();});
 it('escapes applied query text and has no arbitrary links, script, image or private storage',()=>{
  const markup=renderToStaticMarkup(<AnimalFilterSummary filters={{...EMPTY_ANIMAL_FILTERS,q:'<img src=x onerror=alert(1)>'}} onChange={()=>{}}/>);
  expect(markup).toContain('&lt;img');expect(markup).not.toMatch(/<img|<script|<a\b|localStorage|sessionStorage/);expect(markup).toContain('type="button"');
 });
});
