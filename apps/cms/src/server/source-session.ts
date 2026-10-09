import 'server-only';
/** Only the existing WordPress logged-in credential is forwarded to the fixed source. */
export function selectSourceCookie(header: string | null): string | null {
  if (!header || header.length > 8192 || /[\r\n\u0000-\u001f\u007f]/.test(header)) return null;
  const matches: string[] = [];
  for (const part of header.split(';')) {
    const match = part.trim().match(/^(wordpress_logged_in_[a-f0-9]{32})=([^\s;,"\\]{1,4096})$/);
    if (match) matches.push(`${match[1]}=${match[2]}`);
  }
  return matches.length === 1 ? matches[0]! : null;
}
