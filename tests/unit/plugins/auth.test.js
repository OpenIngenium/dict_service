import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import Fastify from 'fastify';
import jwt from 'jsonwebtoken';
import authPlugin from '../../../src/plugins/auth.js';

const SECRET = 'test-secret';

async function buildAuthApp(secret = SECRET) {
  const app = Fastify();
  await app.register(authPlugin, { secret });
  app.get('/protected', { preHandler: app.authenticate }, async (request) => {
    return { user: request.user };
  });
  await app.ready();
  return app;
}

describe('auth plugin', () => {
  let app;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it('throws when no secret is provided', async () => {
    const bad = Fastify();
    await expect(bad.register(authPlugin, {}).ready()).rejects.toThrow(
      'Secret must be provided for auth plugin'
    );
    await bad.close();
  });

  it('allows access and attaches user for a valid bearer token', async () => {
    app = await buildAuthApp();
    const token = jwt.sign({ sub: 'user-1', role: 'admin' }, SECRET);

    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().user.sub).toBe('user-1');
    expect(res.json().user.role).toBe('admin');
  });

  it('accepts a case-insensitive bearer scheme', async () => {
    app = await buildAuthApp();
    const token = jwt.sign({ sub: 'user-2' }, SECRET);

    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: `bEaReR ${token}` }
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().user.sub).toBe('user-2');
  });

  it('rejects requests with no Authorization header', async () => {
    app = await buildAuthApp();

    const res = await app.inject({ method: 'GET', url: '/protected' });

    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Missing or invalid Authorization header');
  });

  it('rejects requests with a non-bearer Authorization header', async () => {
    app = await buildAuthApp();

    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: 'Basic abc123' }
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Missing or invalid Authorization header');
  });

  it('rejects requests with an invalid/expired token', async () => {
    app = await buildAuthApp();
    const token = jwt.sign({ sub: 'user-3' }, 'a-different-secret');

    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: `Bearer ${token}` }
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Invalid or expired token');
  });
});
