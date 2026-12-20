import { randomUUID } from 'node:crypto';

const WINDOW_MS = 3 * 60 * 60 * 1000;

const reply = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

const inRange = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

export function makeHandler(store, now = Date.now) {
  return async (event) => {
    const method = event.requestContext?.http?.method;
    if (method === 'GET') return reply(200, { reports: await store.since(now() - WINDOW_MS) });
    if (method !== 'POST') return reply(405, { error: 'method not allowed' });

    let input;
    try {
      input = JSON.parse(event.body ?? '');
    } catch {
      return reply(400, { error: 'invalid JSON' });
    }
    const { lat, lng, score } = input ?? {};
    // Bounding box around India.
    if (!inRange(lat, 6, 38) || !inRange(lng, 68, 98) || !inRange(score, 0, 100)) {
      return reply(400, { error: 'lat, lng (inside India) and score 0-100 required' });
    }
    const report = {
      id: randomUUID(),
      at: now(),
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
        Item: { ...r, pk: 'REPORT', sk: `${r.at}#${r.id}`, ttl: Math.floor((r.at + WINDOW_MS) / 1000) },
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
      return (out.Items ?? []).map(({ id, at, lat, lng, score }) => ({ id, at, lat, lng, score }));
    },
  };
}

let cached;
export const handler = async (event) => {
  cached ??= makeHandler(await dynamoStore());
  return cached(event);
};
