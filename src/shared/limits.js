/** Upload and snapshot limits shared by the Host and the browser. */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_DESKTOP_BYTES = 50 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/webp']);

export const limitsApi = Object.fromEntries([
  ['ACCEPTED_IMAGE_TYPES', ACCEPTED_IMAGE_TYPES],
  ['MAX_DESKTOP_BYTES', MAX_DESKTOP_BYTES],
  ['MAX_IMAGE_BYTES', MAX_IMAGE_BYTES],
]);
