const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const { env } = require('./config/env');
const { AppError } = require('./utils/errors');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { attachUser } = require('./middleware/auth');
const { asyncHandler } = require('./middleware/asyncHandler');
const { ingestWebhook } = require('./services/paymentService');
const api = require('./routes/api');
const { ping } = require('./config/db');

async function databaseReadiness(req, res) {
  try {
    await ping();
    res.json({ status: 'ready', database: 'connected' });
  } catch (error) {
    res.status(503).json({
      status: 'not_ready',
      database: 'disconnected',
      error: 'database_unavailable',
    });
  }
}

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: { imgSrc: ["'self'", 'data:', 'blob:'] },
    },
  }));
  app.use(cors({
    origin: env.corsOrigin,
    credentials: true,
  }));
  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/ready', databaseReadiness);
  app.use((req, res, next) => {
    req.requestId = crypto.randomUUID();
    res.set('X-Request-Id', req.requestId);
    next();
  });

  app.post(
    '/api/v1/payments/webhooks/:provider',
    express.raw({ type: () => true, limit: '256kb' }),
    asyncHandler(async (req, res) => {
      const result = await ingestWebhook(req.params.provider, req.body, req.get('x-petlov-signature'));
      res.json(result);
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    if (req.get('x-petlov-client') !== 'web') {
      next(new AppError(403, 'invalid_client', 'This request was rejected.'));
      return;
    }
    next();
  });
  app.use(attachUser);
  app.use('/api/v1', api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
