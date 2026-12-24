export const MIME_EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/**
 * Identify an accepted static image by its bytes, never by its filename.
 * @param buffer
 */
export function detectMime(buffer) {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function isAnimatedPng(buffer) {
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if (type === 'acTL') {
      return true;
    }
    if (type === 'IDAT' || type === 'IEND') {
      return false;
    }
    const next = offset + 12 + length;
    if (next <= offset || next > buffer.length) {
      return false;
    }
    offset = next;
  }
  return false;
}

function isAnimatedWebp(buffer) {
  if (
    buffer.length >= 21 &&
    buffer.toString('ascii', 12, 16) === 'VP8X' &&
    (buffer[20] & 0x02) !== 0
  ) {
    return true;
  }
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.toString('ascii', offset, offset + 4);
    if (fourcc === 'ANIM' || fourcc === 'ANMF') {
      return true;
    }
    const size = buffer.readUInt32LE(4 + offset);
    const next = offset + 8 + size + (size & 1);
    if (next <= offset || next > buffer.length) {
      break;
    }
    offset = next;
  }
  return false;
}

/**
 * GIFs are rejected earlier; PNG and WebP need an animation chunk check.
 * @param buffer
 * @param mime
 */
export function isAnimatedImage(buffer, mime) {
  if (mime === 'image/png') {
    return isAnimatedPng(buffer);
  }
  if (mime === 'image/webp') {
    return isAnimatedWebp(buffer);
  }
  return false;
}

export function displayName(input, mime) {
  const fallback = `background.${MIME_EXTENSIONS[mime]}`;
  if (typeof input !== 'string') {
    return fallback;
  }
  const base = input.split(/[/\\]/).pop() || '';
  const clean = base
    .replaceAll(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 160);
  return clean || fallback;
}
