const crypto = require('crypto');
const { formatHM, formatLoose, formatBlock } = require('./time');
const { readJson } = require('./http');

const FILES_URL = 'https://api.x.ai/v1/files';
const MANAGEMENT_URL = 'https://management-api.x.ai/v1';

function dayFilename(day) { return `glen-${day}.md`; }
function hashText(text) { return crypto.createHash('sha256').update(text).digest('hex'); }
function bearer(key) { return { Authorization: `Bearer ${key}` }; }

function dayDocument(state, day, blocks) {
  const tags = new Map(state.tags.map((tag) => [tag.id, tag.name]));
  const grouped = new Map();
  for (const block of blocks) {
    if (!grouped.has(block.tagId)) grouped.set(block.tagId, []);
    grouped.get(block.tagId).push(block);
  }
  const lines = [`# Glen · ${day}`, '', 'Tagged focus time from Glen on this Mac.', ''];
  if (grouped.size === 0) lines.push('No tagged time.', '');
  let total = 0;
  const rows = [...grouped.entries()].sort((a, b) => (tags.get(a[0]) || '').localeCompare(tags.get(b[0]) || ''));
  for (const [tagId, items] of rows) {
    lines.push(`## ${tags.get(tagId) || 'untagged'}`);
    let sum = 0;
    for (const block of items) {
      sum += block.ms;
      const range = block.open ? `${formatHM(block.start)}–now` : `${formatHM(block.start)}–${formatHM(block.end)}`;
      lines.push(`- ${range} · ${formatBlock(block.ms)}${block.open ? ' · still going' : ''}`);
    }
    total += sum;
    lines.push(`Total · ${formatLoose(sum)}`, '');
  }
  if (total) lines.push(`Day total · ${formatLoose(total)}`, '');
  return lines.join('\n');
}

async function listFiles({ fetchImpl, apiKey }) {
  const found = [];
  let token = '';
  for (let page = 0; page < 20; page += 1) {
    const url = new URL(FILES_URL);
    url.searchParams.set('limit', '100');
    url.searchParams.set('order', 'desc');
    url.searchParams.set('sort_by', 'created_at');
    if (token) url.searchParams.set('pagination_token', token);
    const body = await readJson(await fetchImpl(url, { headers: bearer(apiKey) }));
    found.push(...(Array.isArray(body?.data) ? body.data : []));
    token = body?.pagination_token || '';
    if (!token) break;
  }
  return found;
}

async function uploadFile({ fetchImpl, apiKey, filename, text }) {
  const form = new FormData();
  form.append('purpose', 'assistants');
  form.append('file', new Blob([text], { type: 'text/markdown' }), filename);
  const body = await readJson(await fetchImpl(FILES_URL, { method: 'POST', headers: bearer(apiKey), body: form }));
  const fileId = body?.id || body?.file_id;
  if (!fileId) throw new Error('xAI did not return a file id.');
  return fileId;
}

async function deleteFile({ fetchImpl, apiKey, fileId }) {
  const res = await fetchImpl(`${FILES_URL}/${encodeURIComponent(fileId)}`, { method: 'DELETE', headers: bearer(apiKey) });
  if (res.status === 404) return;
  await readJson(res);
}

async function addToCollection({ fetchImpl, managementKey, collectionId, fileId }) {
  const res = await fetchImpl(
    `${MANAGEMENT_URL}/collections/${encodeURIComponent(collectionId)}/documents/${encodeURIComponent(fileId)}`,
    { method: 'POST', headers: bearer(managementKey) },
  );
  if (res.status === 404) throw new Error('That Grok collection was not found. Check the collection id.');
  await readJson(res);
}

function documentFileId(doc) { return doc?.file_metadata?.file_id || doc?.file_id || doc?.id || ''; }
function documentName(doc) { return doc?.file_metadata?.name || doc?.name || doc?.filename || ''; }

async function listCollectionDocs({ fetchImpl, managementKey, collectionId, filename }) {
  const url = new URL(`${MANAGEMENT_URL}/collections/${encodeURIComponent(collectionId)}/documents`);
  url.searchParams.set('limit', '100');
  if (filename) url.searchParams.set('filter', `name:"${filename}"`);
  const body = await readJson(await fetchImpl(url, { headers: bearer(managementKey) }));
  return Array.isArray(body?.documents) ? body.documents : [];
}

async function removeFromCollection({ fetchImpl, managementKey, collectionId, fileId }) {
  const res = await fetchImpl(
    `${MANAGEMENT_URL}/collections/${encodeURIComponent(collectionId)}/documents/${encodeURIComponent(fileId)}`,
    { method: 'DELETE', headers: bearer(managementKey) },
  );
  if (res.status === 404 || res.status === 204) return;
  const text = await res.text();
  if (!res.ok) throw new Error(text || 'Could not remove the previous Grok document.');
}

async function createCollection({ fetchImpl, managementKey }) {
  const body = await readJson(await fetchImpl(`${MANAGEMENT_URL}/collections`, {
    method: 'POST',
    headers: { ...bearer(managementKey), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      collection_name: 'Glen',
      collection_description: 'Daily tagged focus time from Glen.',
    }),
  }));
  const collectionId = body?.collection_id || body?.collectionId;
  if (!collectionId) throw new Error('xAI did not return a collection id.');
  return collectionId;
}

async function checkApiKey({ fetchImpl, apiKey }) {
  const url = new URL(FILES_URL);
  url.searchParams.set('limit', '1');
  await readJson(await fetchImpl(url, { headers: bearer(apiKey) }));
}

async function checkManagementKey({ fetchImpl, managementKey }) {
  await readJson(await fetchImpl(`${MANAGEMENT_URL}/collections`, { headers: bearer(managementKey) }));
}

async function syncGrokDay({ fetchImpl, apiKey, managementKey, collectionId, day, markdown, previous }) {
  if (!apiKey) throw new Error('Add your xAI API key.');
  const filename = dayFilename(day);
  const hash = hashText(markdown);
  const indexed = Boolean(managementKey && collectionId);
  if (previous?.hash === hash && previous.fileId && (!indexed || previous.collectionFileId)) {
    return { ...previous, skipped: true };
  }
  const fileId = await uploadFile({ fetchImpl, apiKey, filename, text: markdown });
  let collectionFileId = '';
  try {
    if (indexed) {
      await addToCollection({ fetchImpl, managementKey, collectionId, fileId });
      collectionFileId = fileId;
      try {
        const docs = await listCollectionDocs({ fetchImpl, managementKey, collectionId, filename });
        for (const doc of docs) {
          const id = documentFileId(doc);
          const name = documentName(doc);
          if (!id || id === fileId) continue;
          if (name && name !== filename) continue;
          await removeFromCollection({ fetchImpl, managementKey, collectionId, fileId: id });
        }
      } catch {
        if (previous?.collectionFileId && previous.collectionFileId !== fileId) {
          await removeFromCollection({ fetchImpl, managementKey, collectionId, fileId: previous.collectionFileId });
        }
      }
    }
    try {
      const files = await listFiles({ fetchImpl, apiKey });
      for (const file of files) {
        const id = file.id || file.file_id;
        const name = file.filename || file.name;
        if (!id || id === fileId || name !== filename) continue;
        await deleteFile({ fetchImpl, apiKey, fileId: id });
      }
    } catch {
      if (previous?.fileId && previous.fileId !== fileId) await deleteFile({ fetchImpl, apiKey, fileId: previous.fileId });
    }
  } catch (err) {
    err.partial = { fileId, collectionFileId, hash: '', syncedAt: Date.now(), error: err.message };
    throw err;
  }
  return { fileId, collectionFileId, hash, syncedAt: Date.now(), error: '', skipped: false };
}

module.exports = {
  FILES_URL, MANAGEMENT_URL, dayFilename, hashText, dayDocument, uploadFile, deleteFile,
  listFiles, addToCollection, createCollection, checkApiKey, checkManagementKey, syncGrokDay, documentFileId,
};
