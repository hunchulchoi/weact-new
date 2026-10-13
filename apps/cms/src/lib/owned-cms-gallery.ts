import {Node} from '@tiptap/core';
export const OwnedCmsGallery=Node.create({name:'ownedCmsGallery',group:'block',content:'ownedCmsPhoto{2,20}',isolating:true,
 parseHTML(){return [{tag:'div[data-owned-cms-gallery="1"]'}];},renderHTML(){return ['div',{'data-owned-cms-gallery':'1'},0];}});
