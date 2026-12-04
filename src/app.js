/**
 * =============================================================================
 * AKILESIYA BACKEND — EXPRESS APPLICATION (src/app.js)
 * Separated from server.js for clean testing and lifecycle isolation.
 * =============================================================================
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');

const env = require('./config/env');
const apiRoutes = require('./routes');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// --- Security & Utility Middlewares ---
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);

app.use(compression());
app.use(morgan(env.env === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// --- Static Asset Serving ---
const publicDir = path.join(__dirname, '..', 'public');
app.use('/uploads', express.static(path.join(publicDir, 'uploads')));
app.use(express.static(publicDir));

// Privacy Policy Routes
app.get(['/privacy.html', '/api/privacy'], (req, res) => {
  res.sendFile(path.join(publicDir, 'privacy.html'));
});

// Root Health Check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    environment: env.env,
    timestamp: new Date().toISOString(),
  });
});

// --- API Routing ---
app.use('/api', apiRoutes);

// --- Global Error Handling Middleware ---
app.use(errorHandler);

module.exports = app;
