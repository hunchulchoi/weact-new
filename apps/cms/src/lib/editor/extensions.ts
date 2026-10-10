import { CmsGallery } from './cms-gallery';
import { CmsPhoto } from './cms-photo';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import { TextStyle } from '@tiptap/extension-text-style';
import type { AnyExtension } from '@tiptap/react';

/** Korean blog editor extensions; deterministic order keeps schema stable. */
export function buildExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      link: { openOnClick: false, autolink: false },
    }),
    TextStyle,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    CmsPhoto,
    CmsGallery,
    Image.extend({parseHTML(){return [{tag:'img[src]',getAttrs:element=>(element as HTMLElement).closest('figure[data-weact-photo]')?false:null}];}}).configure({ inline: false }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
  ];
}
