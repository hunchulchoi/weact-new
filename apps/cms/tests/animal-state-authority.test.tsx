import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {AnimalSource} from '../src/server/animal-source';
import {AnimalNameSource} from '../src/server/animal-name-source';
import {animalDetailValue} from '../src/server/animal-value';
import {AnimalNameEditor} from '../src/components/AnimalNameEditor';
import {nameDetail,nameEnvironment,nameOrigin,nameId,nameInput,nameSession} from './animal-name-fixtures';
const granted=nameDetail({canChangeState:{adoption:true,application:true}});
beforeEach(()=>{for(const [key,value]of Object.entries(nameEnvironment))vi.stubEnv(key,value);});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('optional state authority does not change the existing name contract',()=>{
 it('accepts a strict authoritative descriptor with name edit=false independently',()=>expect(animalDetailValue({...granted,canEdit:false},nameId)).toEqual({...granted,canEdit:false}));
 it('masks state flags without local writes and preserves the optional field',async()=>{vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');const source=new AnimalSource(nameOrigin,async()=>Response.json(granted));expect((await source.detail(nameSession(),nameId)).canChangeState).toEqual({adoption:false,application:false});});
 it('compares the state pair by value during the existing name post/fresh read',async()=>{expect(await new AnimalNameSource(nameOrigin,async()=>Response.json(granted)).saveName(nameSession(),nameId,nameInput)).toEqual(granted);});
 it('preserves a separately validated state descriptor after client name save',async()=>{const onSaved=vi.fn();vi.stubGlobal('fetch',async()=>Response.json(granted));render(<AnimalNameEditor detail={nameDetail({version:3,name:'이전 이름',canChangeState:{adoption:true,application:true}})} onSaved={onSaved} onAuthorityDenied={vi.fn()}/>);fireEvent.change(screen.getByRole('textbox'),{target:{value:'새 이름 🐶'}});fireEvent.click(screen.getByRole('button',{name:'이름 저장'}));await waitFor(()=>expect(onSaved).toHaveBeenCalledWith(granted));});
 it.each(['gzip','br','deflate'])('accepts already-decoded name receipts with bounded %s wire length',async encoding=>{let calls=0;const source=new AnimalNameSource(nameOrigin,async()=>++calls===1?new Response(JSON.stringify(nameDetail()),{headers:{'Content-Type':'application/json','Content-Encoding':encoding,'Content-Length':'120'}}):Response.json(nameDetail()));expect(await source.saveName(nameSession(),nameId,nameInput)).toEqual(nameDetail());});

});
