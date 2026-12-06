
const TIMEOUT_MS = 30000;
const MAX_RETRIES = 1;

async function requestAI(endpoint, payload) {
  // Baca konfigurasi saat fungsi dipanggil.
  const AI_SERVICE_URL = process.env.AI_SERVICE_URL;
  const AI_SERVICE_KEY = process.env.AI_SERVICE_KEY;

  if (!AI_SERVICE_URL || !AI_SERVICE_KEY) {
    throw new Error('Konfigurasi layanan AI belum lengkap');
  }

  const url = `${AI_SERVICE_URL.replace(/\/+$/, '')}${endpoint}`;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      TIMEOUT_MS
    );

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': AI_SERVICE_KEY,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const result = await response.json().catch(() => ({}));

      if (response.ok) {
        return result;
      }

      const error = new Error(
        result.message ||
        `Layanan AI merespons dengan status ${response.status}`
      );

      error.status = response.status;

      if (response.status >= 500 && attempt < MAX_RETRIES) {
        continue;
      }

      throw error;
    } catch (error) {
      const shouldRetry =
        error.name === 'AbortError' ||
        !error.status ||
        error.status >= 500;

      if (shouldRetry && attempt < MAX_RETRIES) {
        continue;
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error('Layanan AI gagal merespons');
}

async function predictIntent(text) {
  return requestAI('/predict-intent', { text });
}

async function askAI({ question, intent, data }) {
  return requestAI('/ask', {
    question,
    intent,
    data,
  });
}

module.exports = {
  predictIntent,
  askAI,
};
