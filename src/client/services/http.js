/**
 * Fetch same-origin JSON and normalize HTTP failures into coded errors.
 * @param {string} url - Same-origin request URL.
 * @param {object} init - Fetch options.
 * @returns {Promise<unknown>} Parsed JSON response payload.
 */
export async function requestJson(url, init) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const error = new Error(`Background request failed (${response.status})`);
    error.code =
      payload && typeof payload.code === 'string' ? payload.code : `http-${response.status}`;
    throw error;
  }
  if (payload === null || typeof payload !== 'object') {
    const error = new Error('Background response was not JSON');
    error.code = 'bad-response';
    throw error;
  }
  return payload;
}
