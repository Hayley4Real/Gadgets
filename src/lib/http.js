async function readBody(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function errorMessage(body, fallback) {
  if (!body) return fallback;
  if (typeof body.error === 'string') return body.error_description || body.error;
  if (body.error && typeof body.error.message === 'string') return body.error.message;
  if (typeof body.message === 'string') return body.message;
  if (typeof body.raw === 'string' && body.raw.trim()) return body.raw.trim().slice(0, 400);
  return fallback;
}

async function readJson(res) {
  const body = await readBody(res);
  if (!res.ok) {
    const err = new Error(errorMessage(body, res.statusText || `Request failed (${res.status})`));
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

module.exports = { readJson, errorMessage, readBody };
