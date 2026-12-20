import { randomUUID } from 'node:crypto';

const HOUR = 60 * 60 * 1000;
// Fog changes fast; road problems usually last longer.
const LIFETIME = { fog: 3 * HOUR, waterlogging: 24 * HOUR, pothole: 24 * HOUR, blocked: 24 * HOUR };

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const inRange = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

export function makeHandler(store, now = Date.now) {
  return async (event) => {
    const method = event.requestContext?.http?.method;
    if (method === 'GET') {
      const all = await store.since(now() - 24 * HOUR);
      return reply(200, { reports: all.filter((r) => r.at >= now() - LIFETIME[r.type ?? 'fog']) });
    }
    if (method !== 'POST') return reply(405, { error: 'method not allowed' });

    let input;
    try {
      input = JSON.parse(event.body ?? '');
    } catch {
      return reply(400, { error: 'invalid JSON' });
    }
    const { lat, lng, type = 'fog' } = input ?? {};
    if (!Object.hasOwn(LIFETIME, type)) return reply(400, { error: 'unknown report type' });
    const score = type === 'fog' ? input?.score : 0;
    // Bounding box around India.
    if (!inRange(lat, 6, 38) || !inRange(lng, 68, 98) || !inRange(score, 0, 100)) {
      return reply(400, { error: 'lat, lng (inside India) and score 0-100 required' });
    }
    const report = {
      id: randomUUID(),
      at: now(),
      type,
      // About 100 m precision, so a report does not pinpoint a home.
      lat: Math.round(lat * 1000) / 1000,
      lng: Math.round(lng * 1000) / 1000,
      score: Math.round(score),
    };
    await store.put(report);
    return reply(201, report);
  };
}

async function dynamoStore() {
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const { DynamoDBDocumentClient, PutCommand, QueryCommand } = await import('@aws-sdk/lib-dynamodb');
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const TableName = process.env.TABLE;
  return {
    async put(r) {
      await db.send(new PutCommand({
        TableName,
        Item: { ...r, pk: 'REPORT', sk: `${r.at}#${r.id}`, ttl: Math.floor((r.at + LIFETIME[r.type]) / 1000) },
      }));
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
