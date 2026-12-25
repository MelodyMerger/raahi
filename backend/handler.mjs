import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { QA } from './qa.mjs';

const HOUR = 60 * 60 * 1000;
// Fog changes fast; road problems usually last longer.
const LIFETIME = { fog: 3 * HOUR, waterlogging: 24 * HOUR, pothole: 24 * HOUR, blocked: 24 * HOUR };

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const sha = (text) => createHash('sha256').update(text).digest('hex');
const sameHash = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const inRange = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

const lifeEnd = (report) => report.at + LIFETIME[report.type ?? 'fog'];

async function findReport(store, now, { reportId, reportAt }) {
  if (typeof reportId !== 'string' || !Number.isInteger(reportAt)) return null;
  const report = await store.getReport(reportAt, reportId);
  return report && lifeEnd(report) > now() ? report : null;
}

// Anyone can ask one of the ready-made questions about a report, without saying who they are.
async function ask(store, now, input) {
  const def = QA[input?.q];
  if (!def) return reply(400, { error: 'unknown question' });
  const report = await findReport(store, now, input);
  if (!report) return reply(404, { error: 'report not found or expired' });
  if (def.only && def.only !== (report.type ?? 'fog')) return reply(400, { error: 'question does not fit this report' });
  await store.putNote({ kind: 'q', reportId: report.id, q: input.q, at: now(), expires: lifeEnd(report) });
  return reply(201, { ok: true });
}

// Only the person who made the report (who holds its secret token) can answer.
async function answer(store, now, input) {
  const def = QA[input?.q];
  if (!def || !Object.hasOwn(def.answers, input.a)) return reply(400, { error: 'unknown answer' });
  const report = await findReport(store, now, input);
  if (!report) return reply(404, { error: 'report not found or expired' });
  if (!sameHash(report.owner, typeof input.token === 'string' ? sha(input.token) : '')) return reply(403, { error: 'only the reporter can answer' });
  const notes = await store.notes();
  if (!notes.some((n) => n.kind === 'q' && n.reportId === report.id && n.q === input.q)) return reply(404, { error: 'nobody asked this' });
  if (notes.some((n) => n.kind === 'a' && n.reportId === report.id && n.q === input.q)) return reply(409, { error: 'already answered' });
  await store.putNote({ kind: 'a', reportId: report.id, q: input.q, a: input.a, at: now(), expires: lifeEnd(report) });
  return reply(201, { ok: true });
}

export function makeHandler(store, now = Date.now) {
  return async (event) => {
    const method = event.requestContext?.http?.method;
    if (method === 'GET') {
      const all = await store.since(now() - 24 * HOUR);
      const reports = all.filter((r) => r.at >= now() - LIFETIME[r.type ?? 'fog']).map(({ owner, ...open }) => open);
      const notes = (await store.notes()).filter((n) => n.expires > now()).map(({ kind, reportId, q, a, at }) => ({ kind, reportId, q, a, at }));
      return reply(200, { reports, notes });
    }
    if (method !== 'POST') return reply(405, { error: 'method not allowed' });

    let input;
    try {
      input = JSON.parse(event.body ?? '');
    } catch {
      return reply(400, { error: 'invalid JSON' });
    }
    if (input?.ask) return ask(store, now, input.ask);
    if (input?.answer) return answer(store, now, input.answer);
    const { lat, lng, type = 'fog' } = input ?? {};
    if (!Object.hasOwn(LIFETIME, type)) return reply(400, { error: 'unknown report type' });
    const score = type === 'fog' ? input?.score : 0;
    // Bounding box around India.
    if (!inRange(lat, 6, 38) || !inRange(lng, 68, 98) || !inRange(score, 0, 100)) {
      return reply(400, { error: 'lat, lng (inside India) and score 0-100 required' });
    }
    // The reporter keeps this secret; only its hash is stored. It lets the reporter, and nobody else, answer questions.
    const token = randomUUID();
    const report = {
      id: randomUUID(),
      owner: sha(token),
      at: now(),
      type,
      // About 100 m precision, so a report does not pinpoint a home.
      lat: Math.round(lat * 1000) / 1000,
      lng: Math.round(lng * 1000) / 1000,
      score: Math.round(score),
    };
    await store.put(report);
    const { owner, ...open } = report;
    return reply(201, { ...open, token });
  };
}

async function dynamoStore() {
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } = await import('@aws-sdk/lib-dynamodb');
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const TableName = process.env.TABLE;
  return {
    async put(r) {
      await db.send(new PutCommand({
        TableName,
        Item: { ...r, pk: 'REPORT', sk: `${r.at}#${r.id}`, ttl: Math.floor((r.at + LIFETIME[r.type]) / 1000) },
      }));
    },
    async getReport(at, id) {
      const out = await db.send(new GetCommand({ TableName, Key: { pk: 'REPORT', sk: `${at}#${id}` } }));
      return out.Item ?? null;
    },
    async putNote(n) {
      await db.send(new PutCommand({
        TableName,
        Item: { ...n, pk: 'NOTE', sk: `${n.reportId}#${n.q}#${n.kind}`, ttl: Math.floor(n.expires / 1000) },
      }));
    },
    async notes() {
      const out = await db.send(new QueryCommand({
        TableName,
        KeyConditionExpression: 'pk = :p',
        ExpressionAttributeValues: { ':p': 'NOTE' },
        Limit: 500,
      }));
      return out.Items ?? [];
    },
    async since(time) {
      const out = await db.send(new QueryCommand({
        TableName,
        KeyConditionExpression: 'pk = :p AND sk >= :s',
        ExpressionAttributeValues: { ':p': 'REPORT', ':s': String(time) },
        ScanIndexForward: false,
        Limit: 500,
      }));
      return (out.Items ?? []).map(({ id, at, type, lat, lng, score }) => ({ id, at, type, lat, lng, score }));
    },
  };
}

let cached;
export const handler = async (event) => {
  cached ??= makeHandler(await dynamoStore());
  return cached(event);
};
