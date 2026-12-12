import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import path from 'node:path';
import { connectDB, disconnectDB, healthCheck, storageDriver } from './config/database.mjs';
import { initEmailService, emailConfigured } from './config/email.mjs';
import { enforcePublicOrigin, getPublicOrigin } from './config/origin.mjs';
import { aiStatus } from './config/ai.mjs';
import { generalLimiter } from './middleware/rateLimiter.mjs';
import { csrfCookie, csrfProtection, csrfToken } from './middleware/csrf.mjs';
import { optionalAuth } from './middleware/auth.mjs';
import authRoutes from './routes/auth.mjs';
import assistantRoutes from './routes/assistant.mjs';
import analyzeRoutes from './routes/analyze.mjs';
import historyRoutes from './routes/history.mjs';
import profileRoutes from './routes/profile.mjs';
import trustRoutes from './routes/trust.mjs';
import extensionRoutes from './routes/extension.mjs';
import adminRoutes from './routes/admin.mjs';
import { startRetentionJob } from './services/retention.mjs';
import { getReleaseInfo } from './config/release.mjs';
import { assertProductionConfig } from './config/production.mjs';
import { verifyEmailTransport } from './config/mailTransport.mjs';
import { runReleasePersistenceProbe } from './services/releasePersistence.mjs';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(import.meta.dirname, 'public');
const publicOrigin = getPublicOrigin();
const release = getReleaseInfo(publicOrigin);

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'script-src': ["'self'"],
        'script-src-attr': ["'none'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        'font-src': ["'self'", 'data:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'"],
        'form-action': ["'self'"],
        'frame-ancestors': ["'none'"],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'upgrade-insecure-requests': process.env.NODE_ENV === 'production' ? [] : null
      }
    },
    crossOriginEmbedderPolicy: false
  })
);

if (process.env.NODE_ENV === 'production') app.use(enforcePublicOrigin(publicOrigin));

app.use(
  cors({
    origin: publicOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token']
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '512kb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));
app.use('/api', generalLimiter);

app.get('/api/version', (req, res) => {
  res.set('Cache-Control', 'no-store').json(release);
});

app.get('/api/health', async (req, res) => {
  const ai = aiStatus();
  const startedAt = Date.now();
  let storage;
  try {
    const result = await healthCheck();
    storage = { ...result, latencyMs: Date.now() - startedAt };
  } catch (error) {
    storage = { ok: false, driver: storageDriver(), latencyMs: Date.now() - startedAt };
  }
  res.set('Cache-Control', 'no-store').status(storage.ok ? 200 : 503).json({
    status: storage.ok ? 'ok' : 'degraded',
    time: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    storage: storage.driver,
    publicOrigin,
    release,
    checks: { storage },
    ai: {
      configured: ai.configured,
      provider: ai.preferred,
      model: ai.preferred ? ai.models[ai.preferred] : null
    },
    emailConfigured: emailConfigured()
  });
});

app.use(csrfCookie);
app.use(csrfProtection(process.env.NODE_ENV === 'production' ? publicOrigin : null));
app.get('/api/csrf', csrfToken);
app.use('/api/auth', authRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/analyze', analyzeRoutes);
app.use('/api', historyRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api', trustRoutes);
app.use('/api/extension', extensionRoutes);
app.use('/api/admin', adminRoutes);

const pages = {
  '/sign-in': 'sign-in.html',
  '/register': 'register.html',
  '/verify-email': 'verify.html',
  '/reset-password': 'reset.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html',
  '/cookies': 'cookies.html',
  '/ai-disclaimer': 'ai-disclaimer.html',
  '/data-controls': 'data-controls.html',
  '/about': 'about.html',
  '/licenses': 'licenses.html',
  '/contact': 'contact.html',
  '/help': 'help.html',
  '/status': 'status.html',
  '/changelog': 'changelog.html',
  '/onboarding': 'onboarding.html',
  '/admin': 'admin.html',
  '/extension': 'extension.html'
};

for (const [route, file] of Object.entries(pages)) {
  app.get(route, (req, res) => {
    if (['/sign-in', '/register', '/verify-email', '/reset-password'].includes(route)) {
      res.set('Cache-Control', 'no-store');
    }
    res.sendFile(path.join(PUBLIC_DIR, file));
  });
}

const toolRoutes = ['/tools/message', '/tools/link', '/tools/website', '/tools/privacy',
  '/tools/terms'];

app.get('/tools/provenance', (req, res) => res.redirect(303, '/dashboard'));

app.get([...toolRoutes, '/dashboard'], optionalAuth, (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!req.user || req.extensionToken) {
    return res.redirect('/sign-in?next=' + encodeURIComponent(req.path.toLowerCase().replace(/\/$/, '')));
  }
  const page = req.path.toLowerCase().replace(/\/$/, '') === '/dashboard' ? 'dashboard.html' : 'workspace.html';
  return res.sendFile(path.join(PUBLIC_DIR, page));
});

app.get('/dashboard.html', (req, res) => res.redirect('/dashboard'));
app.get('/workspace.html', (req, res) => res.redirect('/#tools'));
app.get('/blogs.html', (req, res) => res.redirect(303, '/changelog'));

app.get('/', (req, res) => {
  if (req.query.auth === 'login') return res.redirect('/sign-in');
  if (req.query.auth === 'register') return res.redirect('/register');
  return res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.use(
  express.static(PUBLIC_DIR, {
    maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
    etag: true
  })
);

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Endpoint not found.' });
  }
  res.status(404).send('Not found. Return to <a href="/">FutureX Lab</a>.');
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error:
        'That request is too large. Paste a shorter excerpt.'
    });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  const status = Number.isInteger(err?.status) ? err.status : 500;
  if (status >= 500) {
    res.set('Cache-Control', 'no-store');
    console.error('Server error:', err.code || err.name);
  }
  const message = status === 503 ? 'FutureX Lab is temporarily unavailable. Try again shortly.' :
    status >= 500 ? 'Internal server error.' : err?.message || 'Request could not be processed.';
  res.status(status).json({ error: message });
});

async function start() {
  try {
    assertProductionConfig();
    await connectDB();
    initEmailService();
    if (process.env.BETA_REQUIRE_MAIL_PREFLIGHT === 'true') {
      const mail = await verifyEmailTransport();
      if (!mail.ok || mail.mode !== 'brevo') {
        throw new Error('Public Beta mail preflight failed: ' + (mail.reason || 'wrong-transport'));
      }
      console.log('Public Beta mail preflight: approved HTTPS sender verified');
    }
    const probe = process.env.BETA_PERSISTENCE_PROBE_PHASE;
    if (probe) {
      if (release.channel !== 'public-beta' || storageDriver() !== 'postgres') {
        throw new Error('Public Beta persistence check requires the beta PostgreSQL runtime.');
      }
      const outcome = await runReleasePersistenceProbe(process.env.BETA_PERSISTENCE_PROBE_ID, probe);
      console.log('Public Beta persistence check: ' + outcome);
    }
    startRetentionJob();
    app.listen(PORT, () => {
      const ai = aiStatus();
      console.log(`FutureX Lab running at http://localhost:${PORT}`);
      console.log(
        ai.configured
          ? `AI provider: ${ai.preferred} (${ai.models[ai.preferred]})`
          : 'AI provider: not configured (X Lab AI will use the built-in guide)'
      );
      console.log(
        emailConfigured()
          ? 'Email: configured'
          : 'Email: not configured (verification links appear in development responses)'
      );
    });
  } catch (error) {
    console.error('Failed to start server:', error.code || error.name);
    if (error.name === 'Error' && /^(?:Public Beta |JWT_SECRET |JSON production storage requires )/.test(error.message)) console.error(error.message);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`\n${signal} received, closing database...`);
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
