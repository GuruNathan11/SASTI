import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { seed } from './seed.js';
import { requireAuth, requirePasswordChanged } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import contributionRoutes from './routes/contributions.js';
import donationRoutes from './routes/donations.js';
import { categories, ledger } from './routes/ledger.js';
import sizeRoutes from './routes/sizes.js';
import { settings, publicSettings } from './routes/settings.js';
import dashboardRoutes from './routes/dashboard.js';

const app = express();
app.set('trust proxy', 1); // Render sits behind a proxy

app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// Capacitor's Android WebView uses these origins
const allowed = new Set(['https://localhost', 'http://localhost', 'capacitor://localhost', ...config.corsOrigins]);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowed.has(origin)) return cb(null, true);
      return cb(null, false);
    },
  })
);
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/public-settings', publicSettings);

// Everything below needs a login and a changed first-time password
const member = [requireAuth, requirePasswordChanged];
app.use('/api/users', member, userRoutes);
app.use('/api/contributions', member, contributionRoutes);
app.use('/api/donations', member, donationRoutes);
app.use('/api/categories', member, categories);
app.use('/api/ledger', member, ledger);
app.use('/api/sizes', member, sizeRoutes);
app.use('/api/settings', member, settings);
app.use('/api/dashboard', member, dashboardRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'NOT_FOUND' }));
app.use('/', (req, res) => res.status(200).json("Welcome To Kandha Sasti Thirupani Kulu"));

// Serve the built React app when it exists (single Render service for web + API)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// Error handler: known errors send their code, everything else is logged
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json({ error: err.code });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'TOO_LARGE' });
  if (err.name === 'ValidationError' || err.name === 'CastError') return res.status(400).json({ error: 'INVALID_INPUT' });
  if (err.code === 11000) return res.status(409).json({ error: 'DUPLICATE' });
  console.error(err);
  res.status(500).json({ error: 'SERVER_ERROR' });
});

async function start() {
  await mongoose.connect(config.mongoUri);
  console.log('Connected to MongoDB');
  await seed();
  app.listen(config.port, () => console.log(`API running on http://localhost:${config.port}`));
}

start().catch((e) => {
  console.error('Failed to start:', e.message);
  process.exit(1);
});
