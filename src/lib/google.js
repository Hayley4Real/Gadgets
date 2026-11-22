const crypto = require('crypto');
const { toRfc3339, timeZone } = require('./time');
const { readJson } = require('./http');

const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const COLOR_BY_HUE = { sage: '2', wheat: '5', clay: '6', slate: '7', dusk: '3', sand: '5' };

function pkce() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function randomState() {
  return crypto.randomBytes(16).toString('base64url');
}

function buildAuthUrl({ clientId, redirectUri, codeChallenge, state }) {
  const url = new URL(AUTH_URL);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', SCOPE);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', state);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  return url.toString();
}

function page(message) {
  const safe = String(message).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html><meta charset="utf-8"><title>Glen</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f1ea;color:#1a1f1c;font:18px Georgia,serif}p{max-width:28rem;padding:2rem}</style>
<p>${safe}</p>`;
}

function tokensFrom(body, previous) {
  if (!body || !body.access_token) throw new Error('Google did not return an access token.');
  const refreshToken = body.refresh_token || previous?.refreshToken || '';
  if (!refreshToken) throw new Error('Google did not return a refresh token. Connect again from the day view.');
  return {
    accessToken: body.access_token,
    refreshToken,
    expiry: Date.now() + (Number(body.expires_in) || 3600) * 1000,
  };
}

async function tokenRequest(fetchImpl, params) {
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  return tokensFrom(await readJson(res));
}

async function exchangeCode({ fetchImpl, clientId, clientSecret, code, codeVerifier, redirectUri }) {
  const params = {
    code, client_id: clientId, redirect_uri: redirectUri,
    grant_type: 'authorization_code', code_verifier: codeVerifier,
  };
  if (clientSecret) params.client_secret = clientSecret;
  return tokenRequest(fetchImpl, params);
}

async function refreshAccessToken({ fetchImpl, clientId, clientSecret, tokens }) {
  const params = { client_id: clientId, refresh_token: tokens.refreshToken, grant_type: 'refresh_token' };
  if (clientSecret) params.client_secret = clientSecret;
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  return tokensFrom(await readJson(res), tokens);
}

function eventBody(block, tag) {
  const name = tag?.name || 'Glen';
  return {
    summary: name,
    description: ['Glen', `Tag: ${name}`, block.open ? 'Still going. Glen updates this event as the block continues.' : 'Tagged focus block.'].join('\n'),
    start: { dateTime: toRfc3339(block.start), timeZone: timeZone() },
    end: { dateTime: toRfc3339(block.end), timeZone: timeZone() },
    colorId: COLOR_BY_HUE[tag?.hue] || '2',
    reminders: { useDefault: false },
    extendedProperties: { private: { glenBlockId: block.key } },
  };
}

function planGoogle({ blocks, records, day }) {
  const actions = [];
  const live = new Set(blocks.map((block) => block.key));
  for (const block of blocks) {
    const record = records[block.key];
    if (record?.googleEventId) actions.push({ type: 'patch', key: block.key, eventId: record.googleEventId, block, day });
    else actions.push({ type: 'insert', key: block.key, block, day });
  }
  for (const [key, record] of Object.entries(records || {})) {
    if (record?.day === day && record.googleEventId && !live.has(key)) {
      actions.push({ type: 'delete', key, eventId: record.googleEventId, day });
    }
  }
  return actions;
}

function calendarBase(calendarId) {
  return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId || 'primary')}`;
}

function authHeaders(token, json) {
  const headers = { Authorization: `Bearer ${token}` };
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

async function insertEvent({ fetchImpl, token, calendarId, body }) {
  const res = await fetchImpl(`${calendarBase(calendarId)}/events`, {
    method: 'POST', headers: authHeaders(token, true), body: JSON.stringify(body),
  });
  return readJson(res);
}

async function patchEvent({ fetchImpl, token, calendarId, eventId, body }) {
  const res = await fetchImpl(`${calendarBase(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH', headers: authHeaders(token, true), body: JSON.stringify(body),
  });
  return readJson(res);
}

async function deleteEvent({ fetchImpl, token, calendarId, eventId }) {
  const res = await fetchImpl(`${calendarBase(calendarId)}/events/${encodeURIComponent(eventId)}`, {
    method: 'DELETE', headers: authHeaders(token),
  });
  if (res.status === 404 || res.status === 410) return { deleted: false };
  if (res.status === 204) return { deleted: true };
  await readJson(res);
  return { deleted: true };
}

async function listEvents({ fetchImpl, token, calendarId, timeMin, timeMax }) {
  const items = [];
  let pageToken = '';
  for (let page = 0; page < 5; page += 1) {
    const url = new URL(`${calendarBase(calendarId)}/events`);
    url.searchParams.set('timeMin', toRfc3339(timeMin));
    url.searchParams.set('timeMax', toRfc3339(timeMax));
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('orderBy', 'startTime');
    url.searchParams.set('maxResults', '100');
    if (pageToken) url.searchParams.set('pageToken', pageToken);
    const res = await fetchImpl(url, { headers: authHeaders(token) });
    const body = await readJson(res);
    if (Array.isArray(body?.items)) items.push(...body.items);
    if (!body?.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return items;
}

async function findEvent({ fetchImpl, token, calendarId, blockKey }) {
  const url = new URL(`${calendarBase(calendarId)}/events`);
  url.searchParams.set('privateExtendedProperty', `glenBlockId=${blockKey}`);
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('maxResults', '2');
  const res = await fetchImpl(url, { headers: authHeaders(token) });
  const body = await readJson(res);
  return body?.items?.[0] || null;
}

function parseCredentialsJson(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('That file is not JSON.'); }
  const installed = parsed.installed || parsed.desktop;
  if (!installed || !installed.client_id) {
    throw new Error('Use a Desktop app client. In Google Cloud, create an OAuth client of type Desktop app and download its JSON.');
  }
  return { clientId: String(installed.client_id).trim(), clientSecret: String(installed.client_secret || '').trim() };
}

module.exports = {
  SCOPE, AUTH_URL, TOKEN_URL, pkce, randomState, buildAuthUrl, page, tokensFrom,
  exchangeCode, refreshAccessToken, eventBody, planGoogle, insertEvent, patchEvent,
  deleteEvent, findEvent, listEvents, parseCredentialsJson, calendarBase,
};
