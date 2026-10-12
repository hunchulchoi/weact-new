'use client';
import {createContext} from 'react';
/** Page-owned logout retains its pending/unsaved-input guards while rendered in the shared header. */
export const AdminLogoutContext=createContext<{target:HTMLElement|null;register:()=>()=>void}|null>(null);
