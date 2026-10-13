import {publicDisplayText,richDocumentText} from '@/lib/public-display-text';
import {Fragment,type ReactNode} from 'react';
import type {PublicRichBlock, PublicRichInline} from '@/contracts/public-rich-body';
import {publicRichBodyValue} from '@/lib/public-rich-body';
import './public-rich-body.css';

function inline(parts: PublicRichInline[]): ReactNode {
  return parts.map((part, index) => {
    if (part.type === 'hardBreak') return <br key={index}/>;
    let node: ReactNode = publicDisplayText(part.text);
    for (const mark of part.marks ?? []) {
      if (mark.type === 'bold') node = <strong>{node}</strong>;
      else if (mark.type === 'italic') node = <em>{node}</em>;
      else if (mark.type === 'underline') node = <u>{node}</u>;
      else if (mark.type === 'strike') node = <s>{node}</s>;
      else if (mark.type === 'code') node = <code>{node}</code>;
      else if (mark.type === 'link') node = <a href={mark.attrs.href} rel="noopener noreferrer">{node}</a>;
    }
    return <span key={index}>{node}</span>;
  });
}
/** Validated structured display. The caller must obtain a current public-authorized receipt. */
export function PublicRichBody({document,beforeBlock}: {document: unknown;beforeBlock?:(index:number)=>ReactNode}) {
  const body = publicRichBodyValue(document);
  let tables = 0;
  const block = (node: PublicRichBlock, key: number): ReactNode => {
    if(node.type==='paragraph'&&/^\[목록 수집 요약\]/.test(publicDisplayText(richDocumentText(node)).trim()))return null;
    if (node.type === 'paragraph') return <p key={key} className={node.attrs.textAlign ? 'weact-rich-align-' + node.attrs.textAlign : undefined}>{inline(node.content)}</p>;
    if (node.type === 'heading') {
      const Tag = node.attrs.level === 2 ? 'h2' : 'h3';
      return <Tag key={key} className={node.attrs.textAlign ? 'weact-rich-align-' + node.attrs.textAlign : undefined}>{inline(node.content)}</Tag>;
    }
    if (node.type === 'horizontalRule') return <hr key={key}/>;
    if (node.type === 'blockquote') return <blockquote key={key}>{node.content.map(block)}</blockquote>;
    if (node.type === 'bulletList' || node.type === 'orderedList') {
      const items = node.content.map((item, index) => <li key={index}>{item.content.map(block)}</li>);
      return node.type === 'bulletList' ? <ul key={key}>{items}</ul> : <ol key={key} start={node.attrs.start} type={node.attrs.type ?? undefined}>{items}</ol>;
    }
    const label = '본문 표 ' + ++tables;
    return <div key={key} className="weact-public-rich-body__table" role="region" aria-label={label} tabIndex={0}>
      <table aria-label={label}><tbody>{node.content.map((row, y) => <tr key={y}>{row.content.map((cell, x) => {
        const Tag = cell.type === 'tableHeader' ? 'th' : 'td';
        return <Tag key={x} colSpan={cell.attrs.colspan} rowSpan={cell.attrs.rowspan}>{cell.content.map(block)}</Tag>;
      })}</tr>)}</tbody></table>
    </div>;
  };
  return <div className="weact-public-rich-body">
    {body.document.content.map((node,index)=><Fragment key={index}>{beforeBlock?.(index)}{block(node,index)}</Fragment>)}
    {beforeBlock?.(body.document.content.length)}
    {body.omittedMedia > 0 && <p className="weact-public-rich-body__notice">본문 사진은 아직 이 보기에서 표시되지 않습니다.</p>}
    {body.omittedLinks > 0 && <p className="weact-public-rich-body__notice">링크 이동과 미리보기는 이 보기에서 지원하지 않습니다.</p>}
  </div>;
}
