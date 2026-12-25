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
    buffer[0] === 137 &&
    buffer[1] === 80 &&
    buffer[2] === 78 &&
    buffer[3] === 71 &&
    buffer[4] === 13 &&
    buffer[5] === 10 &&
    buffer[6] === 26 &&
    buffer[7] === 10
  ) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) {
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
  let undecorated = '';
  for (const character of base) {
    const code = character.codePointAt(0);
    if (code >= 32 && code !== 127) {
      undecorated += character;
    }
  }
  const clean = undecorated.trim().slice(0, 160);
  return clean || fallback;
}
