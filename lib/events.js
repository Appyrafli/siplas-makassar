import crypto from 'node:crypto';
import { EVENT_BUS, GCP_PROJECT, url } from './config.js';

let pubsub = null;
async function gcpTopic(topic) {
  if (!pubsub) {
    const { PubSub } = await import('@google-cloud/pubsub');
    pubsub = new PubSub(GCP_PROJECT ? { projectId: GCP_PROJECT } : {});
  }
  return pubsub.topic(topic.replace(/\./g, '-'));
}

/** Terbitkan event. Mode 'pubsub' memakai Google Cloud Pub/Sub, mode 'local' memakai broker lokal. */
export async function publish(topic, payload, source) {
  const event = {
    id: crypto.randomUUID(),
    type: topic,
    source,
    time: new Date().toISOString(),
    data: payload,
  };
  if (EVENT_BUS === 'pubsub') {
    const t = await gcpTopic(topic);
    await t.publishMessage({ json: event, attributes: { type: topic } });
  } else {
    const res = await fetch(`${url('broker')}/publish/${topic}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event),
    });
    if (!res.ok) throw new Error(`Gagal publish ${topic}: ${res.status}`);
  }
  return event;
}

/**
 * Pasang endpoint POST /events yang menerima format push Pub/Sub:
 * { message: { data: base64(JSON event), messageId, attributes }, subscription }
 * Consumer idempotent: event yang sama tidak diproses dua kali (Pub/Sub at-least-once).
 */
export function subscribe(app, handlers, processedIds = new Set()) {
  app.post('/events', async (req, res) => {
    try {
      const msg = req.body?.message;
      if (!msg?.data) return res.status(400).json({ error: 'format push tidak valid' });
      const event = JSON.parse(Buffer.from(msg.data, 'base64').toString('utf8'));
      if (processedIds.has(event.id)) return res.status(204).end();
      const handler = handlers[event.type];
      if (handler) await handler(event);
      processedIds.add(event.id);
      if (processedIds.size > 5000) processedIds.delete(processedIds.values().next().value);
      res.status(204).end();
    } catch (err) {
      console.error('[events] gagal memproses:', err.message);
      res.status(500).json({ error: err.message }); // non-2xx => Pub/Sub/broker akan retry
    }
  });
}
