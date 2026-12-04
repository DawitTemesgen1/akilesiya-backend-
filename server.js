/**
 * =============================================================================
 * AKILESIYA BACKEND - ENTERPRISE SERVER ENTRYPOINT
 * =============================================================================
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');

const env = require('./config/env');
const pool = require('./config/db');
const apiRoutes = require('./routes');
const errorHandler = require('./middleware/errorHandler');

// Initialize Express app
const app = express();

// --- Security & Utility Middlewares ---
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin: true, // Allow request origin reflection for authorized web/mobile clients
    credentials: true,
  })
);

app.use(compression());
app.use(morgan(env.env === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// --- Static Asset Serving ---
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads')));
app.use(express.static(path.join(__dirname, 'public')));

// Privacy Policy Routes
app.get(['/privacy.html', '/api/privacy'], (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'privacy.html'));
});

// Root Health Check
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP', environment: env.env, timestamp: new Date().toISOString() });
});

// --- API Routing ---
app.use('/api', apiRoutes);

// --- Global Error Handling Middleware ---
app.use(errorHandler);

// --- Server Lifecycle & Graceful Teardown ---
const PORT = env.port;
const server = app.listen(PORT, () => {
  console.log(`🚀 [${env.env.toUpperCase()}] Server running on port ${PORT}`);
  console.log(`🩺 Health check accessible at: http://localhost:${PORT}/api/health`);
});

const gracefulShutdown = async (signal) => {
  console.log(`\n🛑 Received ${signal}. Starting graceful shutdown...`);

  server.close(async () => {
    console.log('🔒 Closed HTTP server connections.');
    try {
      if (pool && pool.end) {
        await pool.end();
        console.log('📦 Closed MySQL connection pool.');
      }
      process.exit(0);
    } catch (err) {
      console.error('❌ Error during database pool shutdown:', err.message);
      process.exit(1);
    }
  });

  // Force close after 10s timeout
  setTimeout(() => {
    console.error('⏰ Shutdown timed out. Forcing process termination.');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = app;
