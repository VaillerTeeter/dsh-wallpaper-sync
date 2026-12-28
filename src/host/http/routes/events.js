import { watch } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

import { desktopSourcePath } from '../../config.js';
import { isOwner, sendJson, sendMethodNotAllowed } from '../respond.js';

const SSE_FALLBACK_MS = 2000;
const SSE_KEEP_ALIVE_MS = 15_000;

function beginStream(res) {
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
}

function isOpen(stream) {
  return !(stream.closed || stream.res.writableEnded);
}

function sendUpdate(stream) {
  if (!isOpen(stream)) {
    return;
  }
  stream.res.write(`event: update\ndata: ${Date.now()}\n\n`);
}

function clearHandles(stream) {
  if (stream.debounce !== null) {
    clearTimeout(stream.debounce);
  }
  if (stream.followUp !== null) {
    clearTimeout(stream.followUp);
  }
  if (stream.fallback !== null) {
    clearInterval(stream.fallback);
  }
  if (stream.keepAlive !== null) {
    clearInterval(stream.keepAlive);
  }
}

function closeWatcher(stream) {
  if (stream.watcher === null) {
    return;
  }
  try {
    stream.watcher.close();
  } catch {
    // The watcher may already have been closed by its own error handler.
  }
  stream.watcher = null;
}

function cleanup(stream) {
  if (stream.closed) {
    return;
  }
  stream.closed = true;
  clearHandles(stream);
  closeWatcher(stream);
  stream.eventStreams.delete(stream.cleanup);
  if (!stream.res.writableEnded) {
    stream.res.end();
  }
}

function createStream(res, eventStreams) {
  const stream = {
    res,
    eventStreams,
    closed: false,
    watcher: null,
    debounce: null,
    followUp: null,
    fallback: null,
    keepAlive: null,
    lastMtimeMs: null,
    lastSize: null,
  };
  stream.cleanup = () => cleanup(stream);
  return stream;
}

function scheduleNotify(stream, delay = 70) {
  if (!isOpen(stream)) {
    return;
  }
  if (stream.debounce !== null) {
    clearTimeout(stream.debounce);
  }
  if (stream.followUp !== null) {
    clearTimeout(stream.followUp);
    stream.followUp = null;
  }
  stream.debounce = setTimeout(() => {
    stream.debounce = null;
    sendUpdate(stream);
    // A second notification catches a wallpaper file that was still being replaced.
    stream.followUp = setTimeout(() => {
      stream.followUp = null;
      sendUpdate(stream);
    }, 350);
  }, delay);
}

function watchDesktopSource(stream, sourceName) {
  const source = desktopSourcePath();
  if (source === null) {
    return;
  }
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- watches the trusted Windows desktop wallpaper directory
    stream.watcher = watch(path.dirname(source), { persistent: false }, (_event, filename) => {
      if (
        filename !== null &&
        filename !== undefined &&
        String(filename).toLowerCase() !== sourceName
      ) {
        return;
      }
      scheduleNotify(stream, 60);
    });
    stream.watcher.on('error', () => closeWatcher(stream));
  } catch {
    stream.watcher = null;
  }
}

async function checkSource(stream, source) {
  if (!isOpen(stream)) {
    return;
  }
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- stats the trusted Windows desktop wallpaper source
    const info = await stat(source);
    if (info.mtimeMs !== stream.lastMtimeMs || info.size !== stream.lastSize) {
      const isInitialObservation = stream.lastMtimeMs === null && stream.lastSize === null;
      stream.lastMtimeMs = info.mtimeMs;
      stream.lastSize = info.size;
      if (!isInitialObservation) {
        scheduleNotify(stream, 30);
      }
    }
  } catch {
    // A missing or transient wallpaper is retried by the next stat tick.
  }
}

function observeDesktopSource(stream) {
  const source = desktopSourcePath();
  if (source === null) {
    return;
  }
  watchDesktopSource(stream, path.basename(source).toLowerCase());
  checkSource(stream, source);
  stream.fallback = setInterval(() => {
    checkSource(stream, source);
  }, SSE_FALLBACK_MS);
}

function startKeepAlive(stream) {
  stream.keepAlive = setInterval(() => {
    if (isOpen(stream)) {
      stream.res.write(': keep-alive\n\n');
    }
  }, SSE_KEEP_ALIVE_MS);
}

/**
Long-lived Server-Sent Events stream for desktop wallpaper changes. The
directory watcher normally wakes the client within a fraction of a second;
a stat fallback catches missed events, and the client keeps its own fast
polling fallback for reconnects.
@param {object} root0 - Handler dependencies.
@param {Set<() => void>} root0.eventStreams - Active stream cleanup callbacks.
@returns {(req: object, res: object, peer: object) => void} Request handler for the SSE endpoint.
*/
export function createEventsHandler({ eventStreams }) {
  return (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { code: 'forbidden' });
      return;
    }
    if (req.method !== 'GET') {
      sendMethodNotAllowed(res, 'GET');
      return;
    }
    beginStream(res);
    const stream = createStream(res, eventStreams);
    eventStreams.add(stream.cleanup);
    res.on('close', stream.cleanup);
    res.on('error', stream.cleanup);
    req.on('aborted', stream.cleanup);
    // Ask a newly connected client to refresh once, so a change made while the
    // stream was disconnected is picked up immediately after reconnect.
    sendUpdate(stream);
    observeDesktopSource(stream);
    startKeepAlive(stream);
  };
}
