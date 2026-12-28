import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { fail } from './respond.js';

/**
Resolved from this module (src/wpe) to the bundle's top-level vendor/.
*/
const VENDOR_DIR = fileURLToPath(new URL('../../vendor/', import.meta.url));
const vendorCache = { value: null };

export async function serveWebWallGl(req, res, fileName = 'webwallgl.global.min.js') {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    fail(res, 405, 'Method not allowed');
    return;
  }
  if (fileName !== 'webwallgl.global.min.js') {
    fail(res, 404, 'Not found');
    return;
  }
  try {
    if (vendorCache.value === null) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- reads the fixed vendor filename after exact filename allowlisting
      vendorCache.value = await readFile(path.join(VENDOR_DIR, fileName));
    }
    res.writeHead(200, {
      'content-type': 'text/javascript; charset=utf-8',
      'content-length': String(vendorCache.value.length),
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(vendorCache.value);
    }
  } catch {
    fail(res, 500, 'Renderer asset unavailable');
  }
}
