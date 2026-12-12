async function fetchJson(url, { timeoutMs = 8000, method = 'GET', body, headers = {} } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method,
      body,
      headers: { accept: 'application/json', 'user-agent': 'PetlovPaymentMonitor/1.0', ...headers },
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      const error = new Error(`Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return text ? JSON.parse(text) : null;
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry(work) {
  let last;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      last = error;
      if (attempt < 2) await sleep(400 * (2 ** attempt));
    }
  }
  throw last;
}

module.exports = { fetchJson, withRetry };
