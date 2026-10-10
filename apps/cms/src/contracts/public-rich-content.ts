import type {PublicContentReceipt} from './public-content';
import type {PublicRichDocument} from './public-rich-body';

/** Current anonymous publication receipt; document contains no media or link grants. */
export type PublicRichContentReceipt = Omit<PublicContentReceipt, 'bodyText'> & {
 document: PublicRichDocument;
 omittedMedia: number;
 omittedLinks: number;
};
