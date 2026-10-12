import type {ReactNode} from 'react';
import {PublicSiteHeader} from '@/components/PublicSiteHeader';
import {PublicSiteFooter} from '@/components/PublicSiteFooter';
import {PublicPopupLayer} from '@/components/PublicPopupLayer';
export default function PublicLayout({children}:{children:ReactNode}){
 return <><PublicSiteHeader pilotNavigation/>{children}<PublicSiteFooter/><PublicPopupLayer/></>;
}
