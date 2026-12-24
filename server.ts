import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createOrderingRouter } from './server/orderingRoutes.js';
import { createLocationRouter } from './server/locationRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'TASTIQUE' });
  });

  app.get('/api/config/status', (_req, res) => {
    const razorpayConfigured = Boolean(
      process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
    );
    const mapsConfigured = Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY);
    res.json({
      razorpayConfigured,
      mapsConfigured,
    });
  });

  // Mount full ordering API: /api/cart/*, /api/orders/*, /api/payments/*
  app.use('/api', createOrderingRouter());
  // Mount accurate road-distance & geocoding API: /api/location/*
  app.use('/api/location', createLocationRouter());

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`TASTIQUE server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TASTIQUE server:', err);
  process.exit(1);
});
