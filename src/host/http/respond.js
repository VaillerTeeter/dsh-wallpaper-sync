export function sendJson(res, status, payload) {
  if (res.writableEnded) {
    return;
  }
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(JSON.stringify(payload));
}

export function sendMethodNotAllowed(res, allow) {
  res.setHeader('allow', allow);
  sendJson(res, 405, { code: 'method-not-allowed' });
}

export function isOwner(peer) {
  return peer?.principal?.kind === 'owner';
}
