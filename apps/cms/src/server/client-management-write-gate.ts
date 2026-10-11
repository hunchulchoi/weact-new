import 'server-only';
import {loadConfig} from './config';
/** Client-account mutations stay disabled unless the existing isolated fixture gate is valid. */
export function clientManagementWritesEnabled():boolean{try{return loadConfig().writesEnabled;}catch{return false;}}
