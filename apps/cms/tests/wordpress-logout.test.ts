import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {WordPressSource} from '@/server/wordpress-source';
const COOKIE='wordpress_logged_in_'+'a'.repeat(32)+'=signed%7Ctoken';
beforeEach(()=>{vi.stubEnv('WEACT_CMS_ALLOW_STAGE_HTTP','1');vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://127.0.0.1:18082');vi.stubEnv('WEACT_CMS_WRITE_ENABLED','0');});
afterEach(()=>vi.unstubAllEnvs());
function bootstrap(){return {actor:{id:7,label:'임시 사용자'},restNonce:'abc1234567',expiresAt:Date.now()+600000};}
describe('native current-session logout transport',()=>{
  it('uses dedicated permission-independent bootstrap then fixed native POST',async()=>{
    const f=vi.fn().mockResolvedValueOnce(Response.json(bootstrap())).mockResolvedValueOnce(Response.json({loggedOut:true}));
    const s=new WordPressSource('http://weact-new-nginx-1',f);expect(await s.logout('other=secret; '+COOKIE)).toEqual({loggedOut:true});
    expect(f).toHaveBeenCalledTimes(2);expect(f.mock.calls[0]![0]).toBe('http://weact-new-nginx-1/wp-admin/admin-post.php?action=weact_cms_logout_session');
    expect(f.mock.calls[1]![0]).toBe('http://weact-new-nginx-1/wp-json/weact/v1/next-cms/logout');
    const init=f.mock.calls[1]![1];expect(init.method).toBe('POST');expect(init.body).toBe('{}');expect(init.headers.Cookie).toBe(COOKIE);expect(init.headers['X-WP-Nonce']).toBe('abc1234567');expect(init.cache).toBe('no-store');expect(init.redirect).toBe('error');
  });
  it('refuses absent or ambiguous logged-in cookie without fetch',async()=>{
    const f=vi.fn();const s=new WordPressSource('http://weact-new-nginx-1',f);
    for(const header of [null,'other=secret',COOKIE+'; '+COOKIE])await expect(s.logout(header)).rejects.toMatchObject({status:401});expect(f).not.toHaveBeenCalled();
  });
  it.each([{loggedOut:false},{loggedOut:true,restNonce:'secret'},null,[]])('rejects malformed logout response',async(body)=>{
    const f=vi.fn().mockResolvedValueOnce(Response.json(bootstrap())).mockResolvedValueOnce(Response.json(body));
    await expect(new WordPressSource('http://weact-new-nginx-1',f).logout(COOKIE)).rejects.toMatchObject({status:503});
  });
  it('keeps normal session bootstrap distinct',async()=>{
    const f=vi.fn().mockResolvedValueOnce(Response.json(bootstrap()));await new WordPressSource('http://weact-new-nginx-1',f).authenticate(COOKIE);
    expect(f.mock.calls[0]![0]).toBe('http://weact-new-nginx-1/wp-admin/admin-post.php?action=weact_cms_session');
  });
  it('does not POST after invalid/expired bootstrap or failed upstream',async()=>{
    for(const response of [Response.json({...bootstrap(),expiresAt:Date.now()-1}),Response.json({code:'private-token'},{status:401})]){
      const f=vi.fn().mockResolvedValueOnce(response);await expect(new WordPressSource('http://weact-new-nginx-1',f).logout(COOKIE)).rejects.toHaveProperty('status');expect(f).toHaveBeenCalledTimes(1);
    }
  });
});
