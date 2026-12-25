import { MAX_IMAGE_BYTES } from '../../shared/limits.js';

export async function readImageBody(req) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) {
    const error = new Error('Image is too large');
    error.code = 'too-large';
    throw error;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_IMAGE_BYTES) {
      const error = new Error('Image is too large');
      error.code = 'too-large';
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total);
}

export async function readSmallJsonBody(req) {
  const limit = 4096;
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    const error = new Error('Request body is too large');
    error.code = 'too-large';
    throw error;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) {
      const error = new Error('Request body is too large');
      error.code = 'too-large';
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, total).toString('utf8');
}
