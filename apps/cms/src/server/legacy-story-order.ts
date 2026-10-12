import 'server-only';
/** Imported WP dates describe the migration run. Original board indices retain posting order. */
export function legacyStoryPublicationOrder(alias:''|'c'=''):string{
 const field=alias?alias+'.':'';
 return `substring(${field}source_url FROM '[?&]com_board_idx=([0-9]{1,9})(?:&|$)')::integer DESC NULLS LAST, ${field}published_at DESC NULLS LAST, ${field}modified_at DESC, ${field}content_id ASC`;
}
