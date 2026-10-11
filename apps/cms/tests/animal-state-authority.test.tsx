import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {animalDetailValue} from '../src/server/animal-value';
import {AnimalNameEditor} from '../src/components/AnimalNameEditor';
import {nameDetail,nameId} from './animal-name-fixtures';

const granted=nameDetail({canChangeState:{adoption:true,application:true}});
afterEach(()=>vi.unstubAllGlobals());

describe('optional animal state authority',()=>{
 it('accepts a strict authoritative descriptor with name edit disabled',()=>{
  expect(animalDetailValue({...granted,canEdit:false},nameId)).toEqual({...granted,canEdit:false});
 });

 it('preserves the separate state descriptor after a client name save',async()=>{
  const onSaved=vi.fn();vi.stubGlobal('fetch',async()=>Response.json(granted));
  render(<AnimalNameEditor detail={nameDetail({version:3,name:'이전 이름',canChangeState:{adoption:true,application:true}})} onSaved={onSaved} onAuthorityDenied={vi.fn()}/>);
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'새 이름 🐶'}});
  fireEvent.click(screen.getByRole('button',{name:'이름 저장'}));
  await waitFor(()=>expect(onSaved).toHaveBeenCalledWith(granted));
 });
});
