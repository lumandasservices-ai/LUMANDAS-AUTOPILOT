const fs = require('fs');
const path = require('path');

const logFile = path.resolve(__dirname, '../../logs/errors.log');

function logError(error, request = {}) {
  const message = String(error?.message || 'Unknown error')
    .replace(/(shpat_|shpca_|Bearer\s+)[A-Za-z0-9._-]+/gi, '[redacted]')
    .slice(0, 1000);
  const entry = {
    timestamp: new Date().toISOString(),
    method: request.method || 'UNKNOWN',
    path: request.path || request.originalUrl || 'unknown',
    name: String(error?.name || 'Error').slice(0, 100),
    message
  };

  try {
    fs.mkdirSync(path.dirname(logFile), {
      recursive: true,
      mode: 0o700
    });
    fs.appendFileSync(logFile, JSON.stringify(entry) + '\n', {
      mode: 0o600
    });
  } catch (loggingError) {
    console.error('Unable to write application error log:', loggingError);
    console.error('Original application error:', entry);
  }
}

module.exports = { logError };
