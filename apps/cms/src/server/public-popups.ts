import 'server-only';
import {cache} from 'react';
import {PostgresPublicPopupReader} from '@/infrastructure/postgres-public-popup-reader';
import {cmsPostgresRuntime} from './cms-postgres-runtime';

/** A request scoped read keeps admin routes out of the public popup query path. */
export const loadActivePublicPopups=cache(async()=>{
 try{return await new PostgresPublicPopupReader(cmsPostgresRuntime().pool).active();}
 catch{return [];}
});
