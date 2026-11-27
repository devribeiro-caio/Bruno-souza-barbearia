'use strict';
const path = require('path');
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/error');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // ---- CORS: libera o app mobile (Expo) e o preview web ----
  const allowAll = config.allowedOrigins.includes('*');
  app.use(cors({
    origin(origin, cb) {
      // apps React Native nao enviam header Origin em producao
      if (!origin || allowAll || config.allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error(`Origem nao permitida pelo CORS: ${origin}`));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }));

  app.use(express.json({ limit: '300kb' }));
  app.use(express.urlencoded({ extended: true, limit: '120kb' }));

  // Seguranca basica sem dependencias extras
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    if (config.env === 'production') res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });

  // Limite global (generoso) + limite especifico aplicado na rota publica
  app.use('/api/', rateLimit({
    windowMs: 60 * 1000,
    max: Number(process.env.API_RATE || 600),
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.method === 'OPTIONS' || (config.env === 'development' && req.ip === '127.0.0.1'),
    message: { ok: false, error: 'Muitas requisicoes. Tente novamente em instantes.' },
  }));

  // Log curto das chamadas de API
  app.use('/api', (req, res, next) => {
    const t0 = Date.now();
    res.on('finish', () => {
      if (req.path === '/health') return;
      console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - t0}ms)`);
    });
    next();
  });

  app.use('/api', routes);

  // ---- App web (funciona em desktop e mobile; PWA instalavel) ----
  app.use(express.static(PUBLIC_DIR, {
    extensions: ['html'],
    maxAge: config.env === 'production' ? '1h' : 0,
    setHeaders(res, filePath) {
      if (filePath.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
      if (filePath.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
    },
  }));

  // SPA fallback: qualquer rota nao-API entrega o app
  app.get(/^\/(?!api\/).*/, (req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'), (err) => { if (err) next(); });
  });

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp, PUBLIC_DIR };


