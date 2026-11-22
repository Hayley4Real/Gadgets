const { dayKey } = require('./time');
const { dayView, syncableBlocks } = require('./aggregate');
const google = require('./google');
const grok = require('./grok');

function canSync(state) {
  if (state.settings.syncTarget === 'google') {
    return Boolean(state.settings.google.clientId && state.settings.google.tokens?.refreshToken);
  }
  if (state.settings.syncTarget === 'grok') return Boolean(state.settings.grok.apiKey);
  return false;
}

async function accessTokenFor(state, fetchImpl, onTokens, force) {
  const { clientId, clientSecret, tokens } = state.settings.google;
  if (!tokens?.refreshToken) throw new Error('Add a Desktop client, then connect.');
  if (!force && tokens.accessToken && tokens.expiry > Date.now() + 60000) return tokens.accessToken;
  try {
    const next = await google.refreshAccessToken({ fetchImpl, clientId, clientSecret, tokens });
    onTokens(next);
    return next.accessToken;
  } catch (err) {
    if (err.body?.error === 'invalid_grant' || /invalid_grant/.test(err.message || '')) {
      throw new Error('Google access expired. Connect again from the day view.');
    }
    throw err;
  }
}

async function withAuth(run, getToken) {
  try { return await run(await getToken()); }
  catch (err) {
    if (err.status === 401) return run(await getToken(true));
    throw err;
  }
}

async function syncGoogleDays({ state, days, now, fetchImpl, onTokens }) {
  const records = { ...state.syncRecords };
  const tags = new Map(state.tags.map((tag) => [tag.id, tag]));
  const calendarId = state.settings.google.calendarId || 'primary';
  let tokenMemo = null;
  const getToken = async (force) => {
    if (tokenMemo && !force) return tokenMemo;
    const current = state.settings.google.tokens;
    if (!force && current?.accessToken && current.expiry > Date.now() + 60000) {
      tokenMemo = current.accessToken;
      return tokenMemo;
    }
    tokenMemo = await accessTokenFor(state, fetchImpl, (next) => {
      state = { ...state, settings: { ...state.settings, google: { ...state.settings.google, tokens: next } } };
      onTokens(next);
    }, force);
    return tokenMemo;
  };
  const errors = [];
  for (const day of days) {
    const blocks = syncableBlocks(dayView(state, day, now).blocks);
    for (const action of google.planGoogle({ blocks, records, day })) {
      try {
        if (action.type === 'delete') {
          await withAuth((token) => google.deleteEvent({ fetchImpl, token, calendarId, eventId: action.eventId }), getToken);
          delete records[action.key];
          continue;
        }
        const body = google.eventBody(action.block, tags.get(action.block.tagId));
        if (action.type === 'patch') {
          try {
            await withAuth((token) => google.patchEvent({ fetchImpl, token, calendarId, eventId: action.eventId, body }), getToken);
            records[action.key] = { googleEventId: action.eventId, day };
            continue;
          } catch (err) {
            if (err.status !== 404) throw err;
          }
        }
        let eventId = null;
        await withAuth(async (token) => {
          const existing = await google.findEvent({ fetchImpl, token, calendarId, blockKey: action.key });
          if (existing?.id) {
            await google.patchEvent({ fetchImpl, token, calendarId, eventId: existing.id, body });
            eventId = existing.id;
            return;
          }
          eventId = (await google.insertEvent({ fetchImpl, token, calendarId, body })).id;
        }, getToken);
        if (!eventId) throw new Error('Google Calendar did not return an event id.');
        records[action.key] = { googleEventId: eventId, day };
      } catch (err) {
        errors.push(err.message || 'Calendar sync failed.');
      }
    }
  }
  return { records, tokens: state.settings.google.tokens, error: errors[0] || null };
}

async function syncGrokDays({ state, days, now, fetchImpl }) {
  const grokDays = { ...state.grokDays };
  const { apiKey, managementKey, collectionId } = state.settings.grok;
  let error = null;
  for (const day of days) {
    const blocks = syncableBlocks(dayView(state, day, now).blocks);
    const previous = grokDays[day];
    if (blocks.length === 0 && !previous?.fileId) continue;
    try {
      const result = await grok.syncGrokDay({
        fetchImpl, apiKey, managementKey, collectionId, day,
        markdown: grok.dayDocument(state, day, blocks), previous,
      });
      grokDays[day] = {
        fileId: result.fileId || '', collectionFileId: result.collectionFileId || '',
        hash: result.hash || '', syncedAt: result.syncedAt || Date.now(), error: '',
      };
    } catch (err) {
      error = err.message || 'Grok sync failed.';
      grokDays[day] = {
        fileId: err.partial?.fileId || previous?.fileId || '',
        collectionFileId: err.partial?.collectionFileId || previous?.collectionFileId || '',
        hash: '', syncedAt: previous?.syncedAt || null, error,
      };
    }
  }
  return { grokDays, error };
}

async function syncDays({ state, days, now, fetchImpl }) {
  const uniqueDays = [...new Set((days || []).filter(Boolean))];
  if (!uniqueDays.length) uniqueDays.push(dayKey(now));
  const target = state.settings.syncTarget;
  if (target === 'off') {
    return {
      syncRecords: state.syncRecords, grokDays: state.grokDays,
      googleTokens: state.settings.google.tokens, syncStatus: state.settings.syncStatus, error: null,
    };
  }
  if (target === 'google') {
    let tokens = state.settings.google.tokens;
    const result = await syncGoogleDays({
      state, days: uniqueDays, now, fetchImpl, onTokens: (next) => { tokens = next; },
    });
    return {
      syncRecords: result.records, grokDays: state.grokDays, googleTokens: result.tokens || tokens,
      syncStatus: { target: 'google', at: result.error ? (state.settings.syncStatus?.at || null) : now, error: result.error },
      error: result.error,
    };
  }
  const result = await syncGrokDays({ state, days: uniqueDays, now, fetchImpl });
  return {
    syncRecords: state.syncRecords, grokDays: result.grokDays, googleTokens: state.settings.google.tokens,
    syncStatus: { target: 'grok', at: result.error ? (state.settings.syncStatus?.at || null) : now, error: result.error },
    error: result.error,
  };
}

module.exports = { canSync, syncDays, accessTokenFor };
