// Cross-platform postinstall helper: attempts to set executable bit where supported.
// Safe no-op on Windows if the target doesn't exist or chmod is unsupported.

const fs = require('fs');
const path = require('path');

const target = path.join(__dirname, '..', 'node_modules', '.bin', 'vite');

try {
  if (fs.existsSync(target)) {
    try {
      fs.chmodSync(target, 0o755);
      console.log('OK: set executable bit on', target);
    } catch (err) {
      // Non-fatal: on Windows chmod may be a no-op or fail; ignore.
      console.log('Note: could not set chmod on', target, '-', err && err.message ? err.message : err);
    }
  } else {
    // nothing to do
  }
} catch (e) {
  // swallow any unexpected errors to keep postinstall from failing
}
