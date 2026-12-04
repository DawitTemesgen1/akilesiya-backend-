/**
 * Root entrypoint shim for cPanel / Phusion Passenger compatibility.
 * Delegates directly to the enterprise layered server in src/server.js.
 */
module.exports = require('./src/server');
