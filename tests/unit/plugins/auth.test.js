import { describe, it, expect, afterEach } from '@jest/globals';
import { generateKeyPairSync } from 'node:crypto';
import Fastify from 'fastify';
import jwt from 'jsonwebtoken';
import authPlugin from '../../../src/plugins/auth.js';

// Throwaway RS256 key pair, like the auth-service signing key
const keyPair = () => generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
const { publicKey, privateKey } = keyPair();
const other = keyPair();

const sign = (payload, key = privateKey) => jwt.sign(payload, key, { algorithm: 'RS256' });
const bearer = (token) => ({ authorization: `Bearer ${token}` });

async function buildAuthApp(secret = publicKey) {
  const app = Fastify();
  await app.register(authPlugin, { secret });
  app.get('/protected', { onRequest: app.authenticate }, async (request) => {
    return { user: request.user };
  });
  app.get('/needs-basic', { onRequest: [app.authenticate, app.requireScope('basic')] }, async () => {
    return { ok: true };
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
    const token = sign({ sub: 'user-1', role: 'admin' });

    const res = await app.inject({ method: 'GET', url: '/protected', headers: bearer(token) });

    expect(res.statusCode).toBe(200);
    expect(res.json().user.sub).toBe('user-1');
    expect(res.json().user.role).toBe('admin');
  });

  it('accepts a case-insensitive bearer scheme', async () => {
    app = await buildAuthApp();
    const token = sign({ sub: 'user-2' });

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

  it('rejects a token signed with a different key', async () => {
    app = await buildAuthApp();
    const token = sign({ sub: 'user-3' }, other.privateKey);

    const res = await app.inject({ method: 'GET', url: '/protected', headers: bearer(token) });

    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Invalid or expired token');
  });

  it('rejects an expired token', async () => {
    app = await buildAuthApp();
    const token = sign({ sub: 'user-4', exp: Math.floor(Date.now() / 1000) - 60 });

    const res = await app.inject({ method: 'GET', url: '/protected', headers: bearer(token) });

    expect(res.statusCode).toBe(401);
  });

  it('rejects an HS256 token even when the configured secret would verify it', async () => {
    // Only RS256 is accepted: without the pin this token would pass
    app = await buildAuthApp('shared-secret');
    const token = jwt.sign({ sub: 'user-5', scopes: ['basic'] }, 'shared-secret', { algorithm: 'HS256' });

    const res = await app.inject({ method: 'GET', url: '/protected', headers: bearer(token) });

    expect(res.statusCode).toBe(401);
    expect(res.json().message).toBe('Invalid or expired token');
  });

  describe('requireScope', () => {
    it('accepts scopes as { scope, venue_group_id } objects (auth-service tokens)', async () => {
      app = await buildAuthApp();
      const token = sign({ scopes: [{ scope: 'author', venue_group_id: '' }, { scope: 'basic', venue_group_id: '' }] });

      const res = await app.inject({ method: 'GET', url: '/needs-basic', headers: bearer(token) });

      expect(res.statusCode).toBe(200);
    });

    it('accepts scopes as plain strings (ingenium-lib tokens)', async () => {
      app = await buildAuthApp();
      const token = sign({ scopes: ['config_mgmt', 'basic'] });

      const res = await app.inject({ method: 'GET', url: '/needs-basic', headers: bearer(token) });

      expect(res.statusCode).toBe(200);
    });

    it('returns 403 when the scope is missing', async () => {
      app = await buildAuthApp();
      const token = sign({ scopes: [{ scope: 'config_mgmt' }, 'author'] });

      const res = await app.inject({ method: 'GET', url: '/needs-basic', headers: bearer(token) });

      expect(res.statusCode).toBe(403);
      expect(res.json().message).toBe('user does not have the permission');
    });

    it('returns 403 when the token has no scopes claim', async () => {
      app = await buildAuthApp();
      const token = sign({ username: 'nobody' });

      const res = await app.inject({ method: 'GET', url: '/needs-basic', headers: bearer(token) });

      expect(res.statusCode).toBe(403);
    });

    it('ignores null entries in the scopes claim', async () => {
      app = await buildAuthApp();
      const token = sign({ scopes: [null, 'author'] });

      const res = await app.inject({ method: 'GET', url: '/needs-basic', headers: bearer(token) });

      expect(res.statusCode).toBe(403);
    });

    it('never runs when authentication already failed', async () => {
      app = await buildAuthApp();

      const res = await app.inject({ method: 'GET', url: '/needs-basic' });

      expect(res.statusCode).toBe(401);
    });
  });
});
