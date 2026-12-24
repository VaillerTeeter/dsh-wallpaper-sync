import { watch } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

import { desktopSourcePath } from '../../config.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

const SSE_FALLBACK_MS = 2000;

/**
 * Long-lived Server-Sent Events stream for desktop wallpaper changes. The
 * directory watcher normally wakes the client within a fraction of a second;
 * a stat fallback catches missed events, and the client keeps its own fast
 * polling fallback for reconnects.
 * @param root0
 * @param root0.eventStreams
 */
export function createEventsHandler({ eventStreams }) {
  return async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    if (req.method !== 'GET') {
      sendMethodNotAllowed(res, 'GET');
      return;
    }
    res.statusCode = 200;
    res.setHeader('content-type', 'text/event-stream; charset=utf-8');
    res.setHeader('cache-control', 'no-cache, no-transform');
    res.setHeader('connection', 'keep-alive');
    res.setHeader('x-accel-buffering', 'no');
    res.setHeader('x-content-type-options', 'nosniff');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }
    res.write('retry: 2000\n\n');

    let closed = false;
    let watcher = null;
    let debounce = null;
    let followUp = null;
    let fallback = null;
    let keepAlive = null;
    let lastMtimeMs = null;
    let lastSize = null;

    const sendUpdate = () => {
      if (closed || res.writableEnded) {
        return;
      }
      res.write(`event: update\ndata: ${Date.now()}\n\n`);
    };

    const cleanup = () => {
      if (closed) {
        return;
      }
      closed = true;
      if (debounce !== null) {
        clearTimeout(debounce);
      }
      if (followUp !== null) {
        clearTimeout(followUp);
      }
      if (fallback !== null) {
        clearInterval(fallback);
      }
      if (keepAlive !== null) {
        clearInterval(keepAlive);
      }
      if (watcher !== null) {
        try {
          watcher.close();
        } catch {
          // The watcher may already have been closed by its own error handler.
        }
        watcher = null;
      }
      eventStreams.delete(cleanup);
      if (!res.writableEnded) {
        res.end();
      }
    };

    eventStreams.add(cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
    req.on('aborted', cleanup);

    const notify = () => {
      if (closed || res.writableEnded) {
        return;
      }
      sendUpdate();
    };
    const scheduleNotify = (delay = 70) => {
      if (closed || res.writableEnded) {
        return;
      }
      if (debounce !== null) {
        clearTimeout(debounce);
      }
      if (followUp !== null) {
        clearTimeout(followUp);
        followUp = null;
      }
      debounce = setTimeout(() => {
        debounce = null;
        notify();
        // A second notification catches a wallpaper file that was still being replaced.
        followUp = setTimeout(() => {
          followUp = null;
          notify();
        }, 350);
      }, delay);
    };

    // Ask a newly connected client to refresh once, so a change made while the
    // stream was disconnected is picked up immediately after reconnect.
    sendUpdate();

    const source = desktopSourcePath();
    if (source !== null) {
      const sourceName = path.basename(source).toLowerCase();
      try {
        watcher = watch(path.dirname(source), { persistent: false }, (_event, filename) => {
          if (
            filename !== null &&
            filename !== undefined &&
            String(filename).toLowerCase() !== sourceName
          ) {
            return;
          }
          scheduleNotify(60);
        });
        watcher.on('error', () => {
          try {
            watcher?.close();
          } catch {
            // Already closed.
          }
          watcher = null;
        });
      } catch {
        watcher = null;
      }

      const checkSource = async () => {
        if (closed || res.writableEnded) {
          return;
        }
        try {
          const info = await stat(source);
          if (info.mtimeMs !== lastMtimeMs || info.size !== lastSize) {
            const initialObservation = lastMtimeMs === null && lastSize === null;
            lastMtimeMs = info.mtimeMs;
            lastSize = info.size;
            if (!initialObservation) {
              scheduleNotify(30);
            }
          }
        } catch {
          // A missing or transient wallpaper is retried by the next stat tick.
        }
      };
      void checkSource();
      fallback = setInterval(() => {
        void checkSource();
      }, SSE_FALLBACK_MS);
    }

    keepAlive = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(': keep-alive\n\n');
      }
    }, 15_000);
  };
}
