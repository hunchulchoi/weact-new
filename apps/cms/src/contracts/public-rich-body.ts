/** Display structures only. This type does not authorize publication or media. */
export type PublicRichMark = {type: 'bold' | 'italic' | 'underline' | 'strike' | 'code'} | {type:'link';attrs:{href:string}};
export type PublicRichInline = {type: 'text'; text: string; marks?: PublicRichMark[]} | {type: 'hardBreak'};
export type PublicRichAlignment = 'left' | 'center' | 'right' | 'justify' | null;
export type PublicRichParagraph = {type: 'paragraph'; attrs: {textAlign: PublicRichAlignment}; content: PublicRichInline[]};
export type PublicRichHeading = {type: 'heading'; attrs: {level: 2 | 3; textAlign: PublicRichAlignment}; content: PublicRichInline[]};
export type PublicRichListItem = {type: 'listItem'; content: PublicRichBlock[]};
export type PublicRichList = {type: 'bulletList'; content: PublicRichListItem[]} | {type: 'orderedList'; attrs: {start: number; type: '1' | 'a' | 'A' | 'i' | 'I' | null}; content: PublicRichListItem[]};
export type PublicRichCell = {type: 'tableCell' | 'tableHeader'; attrs: {colspan: number; rowspan: number; colwidth: null}; content: PublicRichParagraph[]};
export type PublicRichTable = {type: 'table'; attrs: {weactNextCms: 1}; content: Array<{type: 'tableRow'; content: PublicRichCell[]}>};
export type PublicRichBlock = PublicRichParagraph | PublicRichHeading | PublicRichList | PublicRichTable | {type: 'blockquote'; content: PublicRichBlock[]} | {type: 'horizontalRule'};
export type PublicRichDocument = {type: 'doc'; content: PublicRichBlock[]};
export type PublicRichBodyValue = {document: PublicRichDocument; omittedMedia: number; omittedLinks: number};
