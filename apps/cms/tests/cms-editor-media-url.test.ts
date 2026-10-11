// @vitest-environment node
import { expect, it } from 'vitest';
import { editorMediaUrl } from '../src/lib/cms-editor-media-url';

const uuid = 'a1421946-9047-4c01-b648-994433365967';
const sha = 'a'.repeat(64);
const path = `/wp-json/weact/v1/cms-media/0/31/${uuid}/v2/${sha}/card_640.webp`;
const context = { resource: 'stories.rescue', id: 'legacy:a1421946-9047-4c01-b648-994433365967' };
const expected = `/wp-json/weact/v1/cms-media/0/31/${uuid}/v2/${sha}/card_640.webp`;

it('binds relative and official HTTPS derivatives to the authoritative editor document', () => {
  for (const owner of ['0', '1', '9007199254740991']) {
    const owned = path.replace('/cms-media/0/', `/cms-media/${owner}/`);
    expect(editorMediaUrl(owned, context)).toBe(expected);
    expect(editorMediaUrl('https://weact-new.devfor.link' + owned, context)).toBe(expected);
  }
  expect(expected).toMatch(/^\/wp-json\/weact\/v1\/cms-media\/0\//);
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
  expect(result).toBe('/wp-json/weact/v1/cms-media/0/9007199254740991/' + uuid + '/v9007199254740991/' + sha + '/card_640.webp');
});

it.each(['card_320', 'card_640', 'detail_960', 'detail_1600'])('supports exactly derivative %s', variant => {
  expect(editorMediaUrl(path.replace('card_640', variant), context))
    .toBe(expected.replace('card_640.webp', variant + '.webp'));
});

it.each(['about', 'volunteer', 'donate', 'stories.intro', 'stories.rescue', 'stories.animal_updates', 'stories.press', 'stories.notice', 'stories.report'])
('accepts authoritative resource %s', resource => {
  const result = editorMediaUrl(path, { resource, id: 'legacy:a1421946-9047-4c01-b648-994433365967' });
  expect(result).not.toBeNull();
  expect(result).toBe(expected);
});

it('accepts a canonical imported-content UUID as the editor identity', () => {
  expect(editorMediaUrl(path, {resource:'stories.rescue',id:'legacy:a1421946-9047-4c01-b648-994433365967'})).toBe(expected);
  expect(editorMediaUrl(path, {resource:'stories.rescue',id:'legacy:a1421946-9047-4c01-b648-99443336596z'})).toBeNull();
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

it.each(['', '19', 'legacy:0', 'legacy:01234567-89ab-cdef-0123-456789abcdef0', 'legacy:01234567-89ab-cdef-0123-456789abcdeg', 'legacy:01234567-89ab-cdef-0123-456789abcdef&token=secret'])
('rejects noncanonical or unsafe authoritative IDs %#', id => {
  expect(editorMediaUrl(path, { resource: context.resource, id })).toBeNull();
});
