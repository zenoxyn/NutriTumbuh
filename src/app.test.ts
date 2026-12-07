import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import app from '../api/index.ts';

test('Vercel serverless Express handler serves built pages, assets, and API routes', async () => {
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    const homeRes = await fetch(`${base}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.doesNotMatch(homeHtml, /@vite\(/);
    assert.match(homeHtml, /\/build\/assets\/.*\.css/);

    const inputRes = await fetch(`${base}/input-ortu`);
    assert.equal(inputRes.status, 200);
    const inputHtml = await inputRes.text();
    const cssMatch = /href="(\/build\/assets\/[^"]+\.css)"/.exec(inputHtml);
    const jsMatch = /src="(\/build\/assets\/[^"]+\.js)"/.exec(inputHtml);
    assert.ok(cssMatch, 'Expected built CSS link on /input-ortu');
    assert.ok(jsMatch, 'Expected built JS script on /input-ortu');

    const assetRes = await fetch(`${base}${cssMatch[1]}`);
    assert.equal(assetRes.status, 200);

    const loginRes = await fetch(`${base}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ortu@gizi.local', password: 'OrtuGizi123' }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as { success: boolean; data?: { token?: string } };
    assert.equal(loginJson.success, true);
    assert.ok(loginJson.data?.token);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
