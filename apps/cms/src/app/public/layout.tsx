import type {ReactNode} from 'react';
import {PublicSiteHeader} from '@/components/PublicSiteHeader';
import {PublicSiteFooter} from '@/components/PublicSiteFooter';
export default function PublicLayout({children}:{children:ReactNode}){
 return <><PublicSiteHeader active="stories"/>{children}<PublicSiteFooter/></>;
}
