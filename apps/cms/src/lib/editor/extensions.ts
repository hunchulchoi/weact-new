import { CmsGallery } from './cms-gallery';
import { CmsLinkCard } from './cms-link-card';
import { CmsPhoto } from './cms-photo';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import { CmsTable, CmsTableRow, CmsTableHeader, CmsTableCell } from './cms-table';
import { TextStyle } from '@tiptap/extension-text-style';
import type { AnyExtension } from '@tiptap/react';

/** Korean blog editor extensions; deterministic order keeps schema stable. */
export function buildExtensions(options:{canPasteLinkCard?:()=>boolean;onPastedLinkCard?:(pos:number)=>void}={}): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      link: { openOnClick: false, autolink: false, linkOnPaste:false, shouldAutoLink:()=>false, HTMLAttributes: {target:null,rel:null,class:null} },
    }),
    TextStyle,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    CmsPhoto,
    CmsGallery,
    CmsLinkCard.configure({canPaste:options.canPasteLinkCard??(()=>true),onPasted:options.onPastedLinkCard}),
    Image.extend({parseHTML(){return [{tag:'img[src]',getAttrs:element=>(element as HTMLElement).closest('figure[data-weact-photo]')?false:null}];}}).configure({ inline: false }),
    CmsTable,
    CmsTableRow,
    CmsTableHeader,
    CmsTableCell,
  ];
}
