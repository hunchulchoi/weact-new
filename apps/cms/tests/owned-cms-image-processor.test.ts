import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { OwnedCmsSharpImageProcessor } from '@/infrastructure/owned-cms-image-processor';

describe('bounded CMS image processing', () => {
  it('re-encodes supported source and creates all fixed WebP variants without enlargement', async () => {
    const source = await sharp({ create: { width: 90, height: 45, channels: 3, background: '#c22b4b' } }).jpeg().toBuffer();
    const result = await new OwnedCmsSharpImageProcessor().process(source, 'image/jpeg');
    expect(result.original.mimeType).toBe('image/jpeg');
    expect(result.original.bytes.subarray(0, 3)).toEqual(Buffer.from([255, 216, 255]));
    expect(Object.keys(result.variants).sort()).toEqual(['card_320', 'card_640', 'detail_1600', 'detail_960']);
    for (const item of Object.values(result.variants)) {
      expect(item.mimeType).toBe('image/webp');
      expect(item.width).toBeLessThanOrEqual(90);
      expect(item.height).toBeLessThanOrEqual(45);
      expect(item.bytes.subarray(8, 12).toString()).toBe('WEBP');
    }
  });
  it('rejects declared MIME mismatches and malformed image data', async () => {
    const png = await sharp({ create: { width: 12, height: 8, channels: 4, background: '#ddd' } }).png().toBuffer();
    await expect(new OwnedCmsSharpImageProcessor().process(png, 'image/jpeg')).rejects.toThrow('Unsupported CMS image');
    await expect(new OwnedCmsSharpImageProcessor().process(Buffer.from('not an image'), 'image/webp')).rejects.toThrow();
  });
});
