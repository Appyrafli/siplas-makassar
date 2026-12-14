// Broker lokal yang meniru push subscription Google Cloud Pub/Sub untuk development & demo offline.
// Fitur: fan-out per topic, retry dengan backoff, dead-letter topic, dan log event untuk dashboard.
// Di produksi (EVENT_BUS=pubsub) broker ini tidak dipakai.
import { createService } from '../../lib/service.js';
import { SUBSCRIPTIONS, url } from '../../lib/config.js';

const MAX_ATTEMPTS = Number(process.env.BROKER_MAX_ATTEMPTS || 30);
const app = createService('broker');

const log = []; // event terbaru
const deadLetters = [];
const pending = new Map(); // key -> {event, subscriber, attempts}
let delivered = 0;

const pushLog = (entry) => {
  log.unshift(entry);
  if (log.length > 200) log.pop();
};

async function deliver(event, subscriber, attempts = 1) {
  const key = `${event.id}:${subscriber}`;
  pending.set(key, { event, subscriber, attempts });
  const body = {
    message: {
      data: Buffer.from(JSON.stringify(event)).toString('base64'),
      messageId: event.id,
      attributes: { type: event.type },
      publishTime: event.time,
    },
    subscription: `projects/local/subscriptions/${event.type}-${subscriber}`,
  };
  try {
    const res = await fetch(`${url(subscriber)}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    pending.delete(key);
    delivered++;
    pushLog({ time: new Date().toISOString(), id: event.id, type: event.type, subscriber, status: 'delivered', attempts });
  } catch (err) {
    if (attempts >= MAX_ATTEMPTS) {
      pending.delete(key);
      deadLetters.unshift({ event, subscriber, error: err.message, time: new Date().toISOString() });
      pushLog({ time: new Date().toISOString(), id: event.id, type: event.type, subscriber, status: 'dead-letter', attempts });
      return;
    }
    pushLog({ time: new Date().toISOString(), id: event.id, type: event.type, subscriber, status: 'retry', attempts, error: err.message });
    const delay = Math.min(1000 * 2 ** (attempts - 1), 5000);
    setTimeout(() => deliver(event, subscriber, attempts + 1), delay);
  }
}

app.post('/publish/:topic', (req, res) => {
  const event = req.body;
  const subscribers = SUBSCRIPTIONS[req.params.topic] || [];
  pushLog({ time: new Date().toISOString(), id: event.id, type: event.type, subscriber: '-', status: 'published', source: event.source });
  for (const s of subscribers) deliver(event, s);
  res.status(202).json({ messageId: event.id, subscribers });
});

app.get('/stats', (_req, res) => {
  res.json({
    topics: SUBSCRIPTIONS,
    delivered,
    pending: [...pending.values()].map((p) => ({ id: p.event.id, type: p.event.type, subscriber: p.subscriber, attempts: p.attempts })),
    deadLetters: deadLetters.slice(0, 50),
    log: log.slice(0, 60),
  });
});

app.post('/dead-letters/replay', (_req, res) => {
  const items = deadLetters.splice(0);
  for (const d of items) deliver(d.event, d.subscriber);
  res.json({ replayed: items.length });
});

app.start();
