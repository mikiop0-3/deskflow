import { BadRequestException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import sharp from 'sharp';

export const maxBytes = 5 * 1024 * 1024;
export interface Screenshot {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

export async function validateScreenshot(file?: Screenshot) {
  if (!file?.buffer?.length) throw new BadRequestException('Choose a non-empty screenshot.');
  const { buffer, mimetype, originalname } = file;
  if (buffer.length > maxBytes) throw new PayloadTooLargeException('Screenshots must be at most 5 MiB.');
  const png = mimetype === 'image/png' && /\.png$/i.test(originalname) &&
    buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const jpeg = mimetype === 'image/jpeg' && /\.jpe?g$/i.test(originalname) &&
    buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
  if (!png && !jpeg) throw new UnsupportedMediaTypeException('Choose a PNG or JPEG screenshot with a matching file extension.');
  try {
    // Decode the image to reject truncated files and fake headers. Bound decompression too.
    const image = sharp(buffer, { limitInputPixels: 24_000_000, failOn: 'warning' });
    const info = await image.metadata();
    if (info.format !== (png ? 'png' : 'jpeg') || (info.pages ?? 1) !== 1) throw new Error();
    await image.stats();
  } catch {
    throw new BadRequestException('Choose a valid, still screenshot up to 24 megapixels.');
  }
  // ASCII-only display/download name. Only a random UUID is used for the storage key.
  const stem = originalname.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9 _-]/g, '_').trim().slice(0, 150) || 'screenshot';
  return { filename: stem + (png ? '.png' : '.jpg'), contentType: mimetype, sizeBytes: buffer.length };
}
