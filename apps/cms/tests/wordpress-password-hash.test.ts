import {createHash} from 'node:crypto';
import vectors from './fixtures/wordpress-password-vectors.json';
import {describe,expect,it} from 'vitest';
import {verifyWordPressPassword} from '../src/infrastructure/wordpress-password-hash';
describe('WP core password hash compatibility without WP/PHP runtime',()=>{
 for(const [index,vector]of vectors.vectors.entries()){
  it(`verifies independent synthetic ${vector.kind} vector ${index}`,async()=>{await expect(verifyWordPressPassword(vector.password,vector.hash)).resolves.toBe(true);});
  it(`rejects wrong password for ${vector.kind} vector ${index}`,async()=>{await expect(verifyWordPressPassword(vector.password+'wrong',vector.hash)).resolves.toBe(false);});
 }
 it('does not trim or normalize raw password before verification',async()=>{const vector=vectors.vectors.find(value=>value.kind==='wp-bcrypt'&&value.password===' raw space ')!;await expect(verifyWordPressPassword(vector.password.trim(),vector.hash)).resolves.toBe(false);});
 it('WP prehash preserves bytes beyond legacy bcrypt truncation length',async()=>{const vector=vectors.vectors.find(value=>value.kind==='wp-bcrypt'&&value.password.endsWith('tail'))!;await expect(verifyWordPressPassword(vector.password.replace('tail','different'),vector.hash)).resolves.toBe(false);});
 it('legacy bare bcrypt accepts the supported PHP and modern bcrypt prefix variants',async()=>{const vector=vectors.vectors.find(value=>value.kind==='bcrypt')!;await expect(verifyWordPressPassword(vector.password,vector.hash.replace('$2y$','$2b$'))).resolves.toBe(true);});
 it('bare legacy bcrypt matches PHP 72-byte truncation while WP prehash does not truncate',async()=>{const {prefix,hash}=vectors.legacyTruncation;await expect(verifyWordPressPassword(prefix+'first suffix',hash)).resolves.toBe(true);await expect(verifyWordPressPassword(prefix+'different suffix',hash)).resolves.toBe(true);await expect(verifyWordPressPassword('y'+prefix.slice(1),hash)).resolves.toBe(false);});
 it.each(['','*','abc','A'.repeat(32),'$H$B12345678'+'a'.repeat(22),'$argon2id$v=19$m=65536,t=4,p=1$anything','$wp$2y$31$'+'a'.repeat(53),'$wp$2y$15$'+'a'.repeat(53),'$P$J12345678'+'a'.repeat(22),'$P$S12345678'+'a'.repeat(22),'$2x$05$'+'a'.repeat(53),'$P$B12345678'+'a'.repeat(21),'$wp$2y$05$'+'a'.repeat(54),'a'.repeat(256)])('rejects unsupported/malformed/work-excess hash kind case',async hash=>{await expect(verifyWordPressPassword('synthetic',hash)).resolves.toBe(false);});
 it.each(['',null,1,'\ud800','a'.repeat(4097),'😀'.repeat(1025)])('rejects invalid/over-byte-limit password case',async password=>{await expect(verifyWordPressPassword(password as string,vectors.vectors[0]!.hash)).resolves.toBe(false);});
 it('accepts 4096-byte raw password at MD5 compatibility boundary',async()=>{const value='😀'.repeat(1024),hash=createHash('md5').update(value).digest('hex');await expect(verifyWordPressPassword(value,hash)).resolves.toBe(true);});
 it('does not accept an uppercase MD5 string or a trailing newline hash alias',async()=>{const hash=createHash('md5').update('synthetic').digest('hex');await expect(verifyWordPressPassword('synthetic',hash.toUpperCase())).resolves.toBe(false);await expect(verifyWordPressPassword('synthetic',hash+'\n')).resolves.toBe(false);});
});
