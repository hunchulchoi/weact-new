import type {ReactNode} from 'react';
import {PublicSiteHeader} from '@/components/PublicSiteHeader';
export default function PublicLayout({children}:{children:ReactNode}){
 return <><PublicSiteHeader active="stories"/>{children}</>;
}
