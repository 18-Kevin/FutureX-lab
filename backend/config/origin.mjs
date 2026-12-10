// The browser app, account emails and cookie-authenticated API share one origin.
export function getPublicOrigin(env = process.env) {
  const configured = env.FRONTEND_URL || env.RENDER_EXTERNAL_URL;
  const value = (configured || `http://localhost:${env.PORT || 3000}`).trim();
  let url;
  try {
    url = new URL(value);
    if (!/^https?:\/\//i.test(value) || url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
        !['http:', 'https:'].includes(url.protocol) || !url.hostname) {
      throw new Error('Invalid origin');
    }
  } catch {
    throw new Error('FRONTEND_URL must be an HTTP or HTTPS origin without a path, credentials, query or fragment.');
  }
  if (env.NODE_ENV === 'production' && (!configured || url.protocol !== 'https:')) {
    throw new Error('Production requires an HTTPS FRONTEND_URL or RENDER_EXTERNAL_URL.');
  }
  return url.origin;
}

export function enforcePublicOrigin(origin) {
  const host = new URL(origin).host;
  return (req, res, next) => {
    // Platform health checks also reach the service over an internal address.
    if (/^\/api\/health\/?$/i.test(req.path) && ['GET', 'HEAD'].includes(req.method)) return next();
    if (req.secure && req.get('host')?.toLowerCase() === host) return next();

    res.set('Cache-Control', 'no-store');
    if (!/^\/api(?:\/|$)/i.test(req.path) && ['GET', 'HEAD'].includes(req.method) &&
        req.originalUrl.startsWith('/')) {
      // Keep the authority fixed even when the incoming path starts with two slashes.
      return res.redirect(302, origin + req.originalUrl);
    }
    return res.status(421).json({ error: 'This request must use the FutureX Lab HTTPS origin.' });
  };
}
