export function fail(res, status, message) {
  if (res.headersSent) {
    res.end();
    return;
  }
  const body = Buffer.from(message);
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
  });
  res.end(body);
}
