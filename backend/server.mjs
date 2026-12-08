import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import path from 'node:path';
import { connectDB, disconnectDB } from './config/database.mjs';
import { initEmailService, emailConfigured } from './config/email.mjs';
import { aiStatus } from './config/ai.mjs';
import { generalLimiter } from './middleware/rateLimiter.mjs';
import authRoutes from './routes/auth.mjs';
import chatRoutes from './routes/chat.mjs';
import analyzeRoutes from './routes/analyze.mjs';
import historyRoutes from './routes/history.mjs';
import profileRoutes from './routes/profile.mjs';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.resolve('./public');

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
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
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

app.use(
  cors({
    origin: process.env.FRONTEND_URL || `http://localhost:${PORT}`,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '30mb' }));
app.use(express.urlencoded({ limit: '1mb', extended: true }));
app.use(generalLimiter);

app.get('/api/health', (req, res) => {
  const ai = aiStatus();
  res.json({
    status: 'ok',
    time: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    ai: {
      configured: ai.configured,
      provider: ai.preferred,
      model: ai.preferred ? ai.models[ai.preferred] : null
    },
    emailConfigured: emailConfigured()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/analyze', analyzeRoutes);
app.use('/api', historyRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api', chatRoutes);

const pages = {
  '/dashboard': 'dashboard.html',
  '/verify-email': 'verify.html',
  '/reset-password': 'reset.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html'
};

for (const [route, file] of Object.entries(pages)) {
  app.get(route, (req, res) => res.sendFile(path.join(PUBLIC_DIR, file)));
}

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
        'That upload is too large. Limits: 8 MB for images, 12 MB for documents, 18 MB for video.'
    });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  const status = Number.isInteger(err?.status) ? err.status : 500;
  if (status >= 500) console.error('Server error:', err);
  res.status(status).json({ error: err?.message || 'Internal server error.' });
});

async function start() {
  try {
    await connectDB();
    initEmailService();
    app.listen(PORT, () => {
      const ai = aiStatus();
      console.log(`FutureX Lab running at http://localhost:${PORT}`);
      console.log(
        ai.configured
          ? `AI provider: ${ai.preferred} (${ai.models[ai.preferred]})`
          : 'AI provider: not configured (chat and AI summaries will be unavailable)'
      );
      console.log(
        emailConfigured()
          ? 'Email: configured'
          : 'Email: not configured (verification links appear in development responses)'
      );
    });
  } catch (error) {
    console.error('Failed to start server:', error);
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
