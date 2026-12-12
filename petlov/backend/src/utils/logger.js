const REDACT = /password|secret|token|authorization|cookie|private|cipher|webhook/i;

function redact(value, depth) {
  if (depth > 4 || value == null) return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = REDACT.test(key) ? '[redacted]' : redact(item, depth + 1);
    }
    return out;
  }
  return value;
}

function write(level, message, fields) {
  const line = {
    time: new Date().toISOString(),
    level,
    message,
    ...redact(fields || {}, 0),
  };
  const stream = level === 'error' ? process.stderr : process.stdout;
  stream.write(`${JSON.stringify(line)}\n`);
}

module.exports = {
  info(message, fields) { write('info', message, fields); },
  warn(message, fields) { write('warn', message, fields); },
  error(message, fields) { write('error', message, fields); },
};
