/* FutureX Lab. Copyright © 2026 FutureX Lab. All rights reserved. */
'use strict';

globalThis.FutureXApiOrigin = function futurexApiOrigin(value) {
  const url = new URL(String(value || '').trim());
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error('Use an HTTPS API address. HTTP is available only for local development.');
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Enter the API origin without credentials, a path, query or fragment.');
  }
  return url.origin;
};
