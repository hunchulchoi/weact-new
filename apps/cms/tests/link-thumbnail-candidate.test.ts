// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {extractLinkThumbnailCandidate} from '../src/server/link-metadata-parse';
const page='https://weact.org/news/item';
describe('private OG thumbnail candidate',()=>{
 it('resolves relative image against the fetched page while ignoring base and body',()=>{expect(extractLinkThumbnailCandidate('<head><base href="https://evil.org/"><meta property="og:image" content="../cover.jpg?a=1&amp;b=2"></head><body><meta property="og:image" content="https://evil.org/x"></body>',page)).toBe('https://weact.org/cover.jpg?a=1&b=2');});
 it.each(['http://weact.org/a','https://127.0.0.1/x','https://localhost/x','https://weact.org:443/a','javascript:alert(1)','https://weact.org/a#x','https://u:p@weact.org/x',' https://weact.org/a','https://weact.org/a\n'])('rejects unsafe source %s',url=>expect(extractLinkThumbnailCandidate('<meta property="og:image" content="'+url+'">',page)).toBeNull());
 it.each(['<meta property="og:image" content="/a"><meta property="og:image" content="/b">','<meta property="og:image" property="og:image" content="/a">','<meta property="og:image" name="og:image" content="/a">','<body><meta property="og:image" content="/a"></body>','<meta property="og:image:secure_url" content="/a">','<meta property="og:image" content="">'])('fails closed for missing or ambiguous candidates',html=>expect(extractLinkThumbnailCandidate(html,page)).toBeNull());
});
