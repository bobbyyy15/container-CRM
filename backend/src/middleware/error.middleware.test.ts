import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { errorHandler, notFound } from './error.middleware';

/** The same parser limit and closing handlers as the real app, without its routes. */
const start = async () => {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.post('/echo', (req, res) => { res.json({ success: true, data: req.body }); });
  app.get('/boom', () => { throw new Error('database password is hunter2'); });
  app.use(notFound);
  app.use(errorHandler);
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => server.close() };
};

const post = (url: string, body: string) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

test('malformed JSON, an oversized body and an unknown path all answer in the JSON envelope', async () => {
  const { base, close } = await start();
  try {
    const malformed = await post(`${base}/echo`, '{"companyName": "x",');
    assert.equal(malformed.status, 400);
    assert.match(malformed.headers.get('content-type') ?? '', /application\/json/);
    assert.equal((await malformed.json()).error.code, 'BODY_INVALID_JSON');

    const oversized = await post(`${base}/echo`, JSON.stringify({ note: 'x'.repeat(11 * 1024 * 1024) }));
    assert.equal(oversized.status, 413);
    assert.equal((await oversized.json()).error.code, 'BODY_TOO_LARGE');

    const missing = await fetch(`${base}/nowhere`);
    assert.equal(missing.status, 404);
    const body = await missing.json();
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'NOT_FOUND');
  } finally {
    close();
  }
});

test('an unexpected error is a 500 that does not repeat its message to the client', async () => {
  const { base, close } = await start();
  const logged = console.error;
  console.error = () => {};
  try {
    const failed = await fetch(`${base}/boom`);
    assert.equal(failed.status, 500);
    const body = await failed.json();
    assert.equal(body.error.code, 'INTERNAL_ERROR');
    assert.doesNotMatch(JSON.stringify(body), /hunter2/);
  } finally {
    console.error = logged;
    close();
  }
});
