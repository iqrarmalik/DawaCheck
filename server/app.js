// Express application: security middleware, static front end and the JSON API.
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import multer from 'multer';
import { resolve } from 'node:path';
import { config, ROOT } from './config.js';
import { getDb } from './db/index.js';
import { ah } from './lib/http.js';
import { HttpError } from './lib/validate.js';
import { loadUser } from './lib/auth.js';
import authRoutes from './routes/auth.js';
import medicineRoutes from './routes/medicines.js';
import pharmacyRoutes from './routes/pharmacies.js';
import reportRoutes from './routes/reports.js';
import meRoutes from './routes/me.js';
import contentRoutes from './routes/content.js';
import adminRoutes from './routes/admin.js';

/** Builds the Express app. Call connectDb() before handling requests. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) app.set('trust proxy', 1); // behind Render/Railway HTTPS proxy

  // NFR-07: force HTTPS in production (the hosting proxy terminates TLS).
  app.use((req, res, next) => {
    if (config.isProduction && !req.secure && req.path !== '/api/health') return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    next();
  });

  // Security headers, including a Content-Security-Policy that only allows scripts
  // from this site (blocks injected inline scripts, a key XSS defence).
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(config.isProduction ? { upgradeInsecureRequests: [] } : {})
      }
    },
    hsts: config.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  }));
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(loadUser);

  // CSRF defence: every state-changing API call must carry a custom header. Browsers
  // will not let another website send it without a CORS preflight, which we never allow.
  app.use('/api', (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.get('X-Requested-With') !== 'DawaCheck') return next(new HttpError(403, 'Request blocked: missing security header.'));
    next();
  });
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  app.get('/api/health', ah(async (_req, res) => {
    // Also checks that MongoDB answers, so a host's health check notices a lost database connection.
    try {
      await getDb().command({ ping: 1 });
      res.json({ ok: true, database: 'up', time: new Date().toISOString() });
    } catch {
      res.status(503).json({ ok: false, database: 'down', time: new Date().toISOString() });
    }
  }));
  app.use('/api/auth', authRoutes);
  app.use('/api/medicines', medicineRoutes);
  app.use('/api/pharmacies', pharmacyRoutes);
  app.use('/api/me', meRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', reportRoutes);
  app.use('/api', contentRoutes);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'API endpoint not found.')));

  // Static front end. Only the public/ folder (and the Leaflet map library) is served,
  // so server code, the database, uploads and .env can never be downloaded.
  app.use('/vendor/leaflet', express.static(resolve(ROOT, 'node_modules', 'leaflet', 'dist'), { maxAge: '30d', immutable: true }));
  app.use('/design', express.static(resolve(ROOT, 'design'), { maxAge: '1d' }));
  app.use(express.static(resolve(ROOT, 'public'), {
    setHeaders: (res, path) => {
      res.set('Cache-Control', /\.(svg|png|jpg|webp|woff2?)$/.test(path) ? 'public, max-age=604800' : 'no-cache');
    }
  }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || !req.accepts('html')) return next();
    res.status(404).sendFile(resolve(ROOT, 'public', 'index.html'));
  });

  // Central error handler: known errors keep their status; anything else is logged
  // and hidden behind a generic 500 message so internals never leak to the browser.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'That file is too large.' : 'The upload could not be processed.';
      return res.status(400).json({ error: message, fields: { [err.field || 'file']: message } });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...(err.fields ? { fields: err.fields } : {}) });
    console.error(`[error] ${req.method} ${req.originalUrl}:`, err);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });
  return app;
}
