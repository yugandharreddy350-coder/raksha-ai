let handler = null;
let bootError = null;

try {
  const mod = require('../dist/bundle.cjs');
  handler = mod.default || mod;
} catch (err) {
  bootError = err;
}

module.exports = (req, res) => {
  if (bootError || typeof handler !== 'function') {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: 'Backend initialization failed',
        code: bootError && bootError.code ? bootError.code : 'BOOT_ERROR',
        message: bootError && bootError.message ? bootError.message : 'Handler is not a function',
        nodeVersion: process.version,
        appModeEnv: process.env.APP_MODE || null,
      })
    );
    return;
  }
  return handler(req, res);
};
