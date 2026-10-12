import type {ReactNode} from 'react';
import {PublicSiteHeader} from '@/components/PublicSiteHeader';
import {PublicSiteFooter} from '@/components/PublicSiteFooter';
import {PublicPopupPlacement} from '@/server/PublicPopupPlacement';
export const dynamic='force-dynamic';
export default function PublicLayout({children}:{children:ReactNode}){
 return <><PublicSiteHeader pilotNavigation/><PublicPopupPlacement/>{children}<PublicSiteFooter/></>;
}
