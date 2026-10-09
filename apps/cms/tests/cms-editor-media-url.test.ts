// @vitest-environment node
import { expect, it } from 'vitest';
import { editorMediaUrl } from '../src/lib/cms-editor-media-url';

const uuid = 'a1421946-9047-4c01-b648-994433365967';
const sha = 'a'.repeat(64);
const path = `/wp-json/weact/v1/cms-media/0/31/${uuid}/v2/${sha}/card_640.webp`;
const context = { resource: 'stories.rescue', id: 'wp:19' };
const expected = `/api/cms/media?resource=stories.rescue&id=wp%3A19&attachment=31&uuid=${uuid}&version=2&sha=${sha}&variant=card_640`;

it('binds relative and official HTTPS derivatives to the authoritative editor document', () => {
  for (const owner of ['0', '1', '9007199254740991']) {
    const owned = path.replace('/cms-media/0/', `/cms-media/${owner}/`);
    expect(editorMediaUrl(owned, context)).toBe(expected);
    expect(editorMediaUrl('https://weact-new.devfor.link' + owned, context)).toBe(expected);
  }
  expect([...new URL(expected, 'https://editor.test').searchParams.keys()])
    .toEqual(['resource', 'id', 'attachment', 'uuid', 'version', 'sha', 'variant']);
});

it('discards the single runtime REST nonce and never emits upstream credentials', () => {
  for (const prefix of ['', 'https://weact-new.devfor.link']) {
    expect(editorMediaUrl(prefix + path + '?_wpnonce=aB01234567', context)).toBe(expected);
  }
  expect(expected).not.toContain('_wpnonce');
});

it('preserves attachment and version at the safe integer boundary without rounding', () => {
  const raw = path.replace('/31/', '/9007199254740991/').replace('/v2/', '/v9007199254740991/');
  const result = editorMediaUrl(raw, context);
  expect(result).not.toBeNull();
  const params = new URL(result!, 'https://editor.test').searchParams;
  expect(params.get('attachment')).toBe('9007199254740991');
  expect(params.get('version')).toBe('9007199254740991');
});

it.each(['card_320', 'card_640', 'detail_960', 'detail_1600'])('supports exactly derivative %s', variant => {
  expect(editorMediaUrl(path.replace('card_640', variant), context))
    .toBe(expected.replace('variant=card_640', 'variant=' + variant));
});

it.each(['about', 'volunteer', 'donate', 'stories.intro', 'stories.rescue', 'stories.animal_updates', 'stories.press', 'stories.notice', 'stories.report'])
('accepts authoritative resource %s', resource => {
  const result = editorMediaUrl(path, { resource, id: 'wp:9007199254740991' });
  expect(result).not.toBeNull();
  expect(new URL(result!, 'https://editor.test').searchParams.get('resource')).toBe(resource);
  expect(new URL(result!, 'https://editor.test').searchParams.get('id')).toBe('wp:9007199254740991');
});

it.each([
  'http://weact-new.devfor.link' + path,
  'https://evil.test' + path,
  'https://weact-new.devfor.link.evil.test' + path,
  'https://user:secret@weact-new.devfor.link' + path,
  'https://weact-new.devfor.link:443' + path,
  'https://WEACT-new.devfor.link' + path,
  '//weact-new.devfor.link' + path,
  'javascript:' + path,
  'data:image/webp;base64,AAAA',
  path.slice(1), path + '#', path + '#private', path + '/', path + '/extra',
  path.replace('/wp-json/', '/wp-json/../wp-json/'),
  path.replace('/wp-json/', '/%77p-json/'),
  path.replace('/cms-media/', '/cms-media%2f'),
  path.replace('/cms-media/', '/cms-media\\'),
  ' ' + path, path + '\n', path + '\u0000', path + '\u007f', path + '\u0085',
  path.replace('/0/31/', '/00/31/'), path.replace('/0/31/', '/-1/31/'),
  path.replace('/0/31/', '/9007199254740992/31/'),
  path.replace('/31/', '/0/'), path.replace('/31/', '/031/'),
  path.replace('/31/', '/9007199254740992/'),
  path.replace('/v2/', '/v0/'), path.replace('/v2/', '/v02/'),
  path.replace('/v2/', '/v9007199254740992/'),
  path.replace(uuid, uuid.toUpperCase()), path.replace(uuid, 'a'.repeat(36)),
  path.replace(sha, sha.toUpperCase()), path.replace(sha, sha.slice(1)),
  path.replace('card_640.webp', 'original.webp'), path.replace('.webp', '.png'),
])('rejects unsafe or noncanonical URL %#', raw => {
  expect(editorMediaUrl(raw, context)).toBeNull();
});

it.each([
  '?', '?_wpnonce=', '?_wpnonce=123456789', '?_wpnonce=12345678901',
  '?_wpnonce=abcdefghij&_wpnonce=abcdefghij',
  '?_wpnonce=abcdefghij&owner=19', '?resource=stories.rescue',
  '?token=secret', '?preview=true', '?rest_route=/weact/v1/cms-media/0',
  '?_wpnonce%5B%5D=abcdefghij', '?%5Fwpnonce=abcdefghij',
  '?_wpnonce=%61bcdefghij', '?_wpnonce=abcdefghij&',
])('rejects query credentials or bypass %#', query => {
  expect(editorMediaUrl(path + query, context)).toBeNull();
});

it.each(['', 'all', 'stories.all', 'stories', 'animals', 'stories.rescue&token=secret'])
('rejects unsupported context resource %#', resource => {
  expect(editorMediaUrl(path, { resource, id: context.id })).toBeNull();
});

it.each(['', '19', 'wp:0', 'wp:019', 'wp:-19', 'wp:1e3', 'wp:9007199254740992', 'wp:19&token=secret'])
('rejects noncanonical or unsafe authoritative IDs %#', id => {
  expect(editorMediaUrl(path, { resource: context.resource, id })).toBeNull();
});
