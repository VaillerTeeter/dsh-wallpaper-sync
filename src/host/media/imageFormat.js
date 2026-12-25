const PNG_MIME = 'image/png';
const JPEG_MIME = 'image/jpeg';
const WEBP_MIME = 'image/webp';

export const MIME_EXTENSIONS = new Map([
  [PNG_MIME, 'png'],
  [JPEG_MIME, 'jpg'],
  [WEBP_MIME, 'webp'],
]);

const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG_MAGIC = Buffer.from([255, 216, 255]);

function hasMagic(buffer, magic) {
  return buffer.length >= magic.length && buffer.subarray(0, magic.length).equals(magic);
}

function isWebp(buffer) {
  return (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  );
}

/**
 * Identify an accepted static image by its bytes, never by its filename.
 * @param {Buffer} buffer - Candidate image bytes.
 * @returns {string | null} Detected MIME type, or null when unsupported.
 */
export function detectMime(buffer) {
  if (hasMagic(buffer, PNG_MAGIC)) {
    return PNG_MIME;
  }
  if (hasMagic(buffer, JPEG_MAGIC)) {
    return JPEG_MIME;
  }
  if (isWebp(buffer)) {
    return WEBP_MIME;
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
 * @param {Buffer} buffer - Validated image bytes.
 * @param {string} mime - Detected image MIME type.
 * @returns {boolean} Whether the image contains animation markers.
 */
export function isAnimatedImage(buffer, mime) {
  if (mime === PNG_MIME) {
    return isAnimatedPng(buffer);
  }
  if (mime === WEBP_MIME) {
    return isAnimatedWebp(buffer);
  }
  return false;
}

export function displayName(input, mime) {
  const fallback = `background.${MIME_EXTENSIONS.get(mime)}`;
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
