/**
 * =============================================================================
 * AKILESIYA BACKEND — SERVER BOOTSTRAP & GRACEFUL SHUTDOWN (src/server.js)
 * =============================================================================
 */

const app = require('./app');
const env = require('./config/env');
const pool = require('./config/db');
const { runAutoMigrations } = require('./config/autoMigrate');

const PORT = env.port;

const server = app.listen(PORT, () => {
  console.log(`🚀 [${env.env.toUpperCase()}] Akilesiya API listening on port ${PORT}`);
  console.log(`🩺 Health probe: http://localhost:${PORT}/api/health`);

  // Run idempotent schema verification in the background on startup
  runAutoMigrations().catch((err) => {
    console.error('⚠️ [AutoMigrate] Background sync failed:', err.message);
  });
});

const gracefulShutdown = async (signal) => {
  console.log(`\n🛑 Received ${signal}. Initiating graceful shutdown...`);

  server.close(async () => {
    console.log('🔒 HTTP server closed.');
    try {
      if (pool && pool.end) {
        await pool.end();
        console.log('📦 MySQL connection pool closed.');
      }
      process.exit(0);
    } catch (err) {
      console.error('❌ Database pool shutdown error:', err.message);
      process.exit(1);
    }
  });

  setTimeout(() => {
    console.error('⏰ Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = server;
