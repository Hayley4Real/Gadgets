const http = require('http');
const google = require('../lib/google');

function connectGoogle({ clientId, clientSecret, fetchImpl = fetch, openUrl, timeoutMs = 180000 }) {
  if (!clientId) return Promise.reject(new Error('Add the Desktop client id and secret first.'));
  return new Promise((resolve, reject) => {
    const { verifier, challenge } = google.pkce();
    const expectedState = google.randomState();
    let settled = false;
    let server;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (server) server.close();
      if (err) reject(err);
      else resolve(value);
    };
    const reply = (res, status, message) => {
      res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(google.page(message));
    };
    server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/') { res.writeHead(404); res.end(); return; }
        if (url.searchParams.get('state') !== expectedState) {
          reply(res, 400, 'Glen could not verify that sign-in. Close this tab and try again.');
          finish(new Error('The Google sign-in response did not match this Glen window.'));
          return;
        }
        const code = url.searchParams.get('code');
        const error = url.searchParams.get('error');
        if (error || !code) {
          reply(res, 400, 'Google did not grant access. Close this tab and try again.');
          finish(new Error(error === 'access_denied' ? 'Google access was declined.' : 'Google did not return a code.'));
          return;
        }
        const port = server.address().port;
        const tokens = await google.exchangeCode({
          fetchImpl, clientId, clientSecret, code, codeVerifier: verifier,
          redirectUri: `http://127.0.0.1:${port}`,
        });
        reply(res, 200, 'Glen is connected. You can close this tab.');
        finish(null, tokens);
      } catch (err) {
        try { reply(res, 500, 'Glen could not finish connecting. Close this tab and try again.'); } catch { /* response may be finished */ }
        finish(err instanceof Error ? err : new Error('Google sign-in failed.'));
      }
    });
    server.on('error', (err) => finish(err));
    const timer = setTimeout(() => finish(new Error('Timed out waiting for Google. Try connecting again.')), timeoutMs);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const url = google.buildAuthUrl({
        clientId, redirectUri: `http://127.0.0.1:${port}`, codeChallenge: challenge, state: expectedState,
      });
      Promise.resolve(openUrl(url)).catch((err) => finish(err));
    });
  });
}

module.exports = { connectGoogle };
