export interface LinkCardMetadata {description:string|null;fetchedAt:string|null}
/** Validate persisted metadata without changing the source text or inventing a timestamp. */
export function validateLinkCardMetadata(description:unknown,fetchedAt:unknown):LinkCardMetadata|null {
  if(description===null && fetchedAt===null)return {description:null,fetchedAt:null};
  if(typeof fetchedAt!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(fetchedAt))return null;
  const date=new Date(fetchedAt);
  if(!Number.isFinite(date.valueOf()) || date.toISOString()!==fetchedAt)return null;
  if(description===null)return {description:null,fetchedAt};
  if(typeof description!=='string' || !description.isWellFormed() || description.length===0 || description.length>500
    || /[\p{Cc}\p{Bidi_Control}\ufffd<>]/u.test(description)
    || /\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(description)
    || description.trim().replace(/\s+/gu,' ')!==description
    || [...description].some(character=>{const scalar=character.codePointAt(0)!;return (scalar>=0xfdd0 && scalar<=0xfdef) || (scalar&0xffff)===0xfffe || (scalar&0xffff)===0xffff;}))return null;
  return {description,fetchedAt};
}
