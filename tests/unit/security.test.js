// Runs the real server (src/server.js) with a fake ArangoDB and a throwaway
// RS256 key, and checks the scope rules on every route:
// reads (GET, bulk_query, vnv/vis/bulk) need 'basic', writes need 'config_mgmt'.
import { jest, describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';

const RAW_DB_ERROR = 'AQL: collection or view not found: commandz [node 10.0.3.7:8529]';
const state = { fail: false, calls: 0 };

function cursor(all = []) {
  return { all: async () => all, next: async () => all[0] ?? null, extra: {} };
}

function touch() {
  state.calls++;
  if (state.fail) throw new Error(RAW_DB_ERROR);
}

function fakeCollection(name) {
  return {
    name,
    exists: async () => true,
    create: async () => ({}),
    ensureIndex: async () => ({}),
    save: async () => ({}),
    byExample: async (example) => { touch(); return cursor([{ _key: 'k1', ...example }]); },
    update: async (key, data) => { touch(); return { new: { _key: key, ...data } }; },
    remove: async () => { touch(); return {}; },
    saveAll: async (docs) => { touch(); return docs.map((d) => ({ new: { _key: 'n1', ...d } })); }
  };
}

const mainDb = {
  collection: (name) => fakeCollection(name),
  query: async () => { touch(); return cursor([]); },
  close: () => {}
};
const systemDb = { listDatabases: async () => ['project_config'], createDatabase: async () => ({}) };

jest.unstable_mockModule('arangojs', () => ({
  Database: jest.fn(() => ({ database: (name) => (name === '_system' ? systemDb : mainDb) }))
}));

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
process.env.PUBLIC_PEM = publicKey;
process.env.NODE_ENV = 'test';

const { default: fastify } = await import('../../src/server.js');

const routes = [];
fastify.addHook('onRoute', (route) => {
  if (route.url.includes('api/v4/') && route.method !== 'HEAD') routes.push(route);
});

const sign = (payload) => jwt.sign({ username: 'user', ...payload }, privateKey, { algorithm: 'RS256', expiresIn: 600 });
const objectScopes = (...names) => names.map((scope) => ({ scope, venue_group_id: '' }));
const TOKENS = {
  none: sign({ scopes: objectScopes('author', 'execute:wsts') }),
  noClaim: sign({}),
  basic: sign({ scopes: objectScopes('basic') }),
  configMgmt: sign({ scopes: objectScopes('config_mgmt') }),
  script: sign({ scopes: ['basic', 'config_mgmt', 'admin'] })
};

const READ_POSTS = [
  '/api/v4/dictionaries/:dictionary_type/versions/:dictionary_version/cmds/bulk_query',
  '/api/v4/dictionaries/:dictionary_type/versions/:dictionary_version/evrs/bulk_query',
  '/api/v4/dictionaries/:dictionary_type/versions/:dictionary_version/channels/bulk_query',
  '/api/v4/dictionaries/:dictionary_type/versions/:dictionary_version/mil1553/bulk_query',
  '/api/v4/vnv/vis/bulk',
  '/api/v4/custom_scripts/bulk_query',
  '/api/v4/step_palette/custom/bulk_query'
];

const expectedScope = (route) => (route.method === 'GET' || READ_POSTS.includes(route.url) ? 'basic' : 'config_mgmt');

function urlFor(route) {
  const params = route.schema?.params?.properties ?? {};
  return route.url.replace(/:(\w+)/g, (_, name) => params[name]?.enum?.[0] ?? 'x1');
}

function call(route, token, payload) {
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  return fastify.inject({ method: route.method, url: urlFor(route), headers, payload });
}

const protectedRoutes = () => routes.filter((r) => !r.url.endsWith('/health'));

describe('scope enforcement on every route (real server)', () => {
  beforeAll(async () => {
    await fastify.ready();
  });

  afterAll(async () => {
    await fastify.close();
  });

  it('registers 50 routes: 24 reads, 25 writes and the public health check', () => {
    expect(routes).toHaveLength(50);
    const scopes = protectedRoutes().map(expectedScope);
    expect(scopes.filter((s) => s === 'basic')).toHaveLength(24);
    expect(scopes.filter((s) => s === 'config_mgmt')).toHaveLength(25);
    expect(protectedRoutes().filter((r) => READ_POSTS.includes(r.url))).toHaveLength(READ_POSTS.length);
  });

  it('documents the enforced scope in each route schema (Swagger)', () => {
    for (const route of protectedRoutes()) {
      expect([route.method, route.url, route.schema.security]).toEqual([route.method, route.url, [{ bearerAuth: [expectedScope(route)] }]]);
    }
  });

  it('keeps /health public', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/v4/health' });
    expect(res.statusCode).toBe(200);
  });

  it('returns 401 without a token on every route', async () => {
    for (const route of protectedRoutes()) {
      const res = await call(route);
      expect([route.method, route.url, res.statusCode]).toEqual([route.method, route.url, 401]);
    }
  });

  it('returns 401 for an HS256 token signed with the public key', async () => {
    const forged = jwt.sign({ scopes: ['basic', 'config_mgmt'] }, publicKey, { algorithm: 'HS256' });
    for (const route of protectedRoutes()) {
      const res = await call(route, forged);
      expect([route.method, route.url, res.statusCode]).toEqual([route.method, route.url, 401]);
    }
  });

  it.each([
    ['a token without the needed scopes', 'none'],
    ['a token without a scopes claim', 'noClaim']
  ])('returns 403 for %s on every route', async (_, who) => {
    for (const route of protectedRoutes()) {
      const res = await call(route, TOKENS[who]);
      expect([route.method, route.url, res.statusCode]).toEqual([route.method, route.url, 403]);
    }
  });

  it("'basic' passes the reads and is refused on every write", async () => {
    for (const route of protectedRoutes()) {
      const res = await call(route, TOKENS.basic);
      const refused = res.statusCode === 403;
      expect([route.method, route.url, refused]).toEqual([route.method, route.url, expectedScope(route) === 'config_mgmt']);
      expect(res.statusCode).not.toBe(401);
    }
  });

  it("'config_mgmt' alone passes the writes and is refused on the reads", async () => {
    for (const route of protectedRoutes()) {
      const res = await call(route, TOKENS.configMgmt);
      const refused = res.statusCode === 403;
      expect([route.method, route.url, refused]).toEqual([route.method, route.url, expectedScope(route) === 'basic']);
    }
  });

  it('accepts ingenium-lib tokens with plain string scopes', async () => {
    const route = routes.find((r) => r.method === 'POST' && r.url.endsWith('/cmds'));
    const res = await call(route, TOKENS.script, [{ command_stem: 'CMD_NEW' }]);
    expect(res.statusCode).toBe(201);
  });

  it('never sends the raw database error to the caller', async () => {
    const candidates = [
      undefined, {}, [], [{}], ['x1'],
      { dictionary_version: '1.0', state: 'PUBLISHED' }, // create a dictionary version
      [{ step_id: 'cs1' }] // create a custom step
    ];
    const unreached = [];
    state.fail = true;
    try {
      for (const route of protectedRoutes()) {
        let reached = false;
        for (const payload of candidates) {
          state.calls = 0;
          const res = await call(route, TOKENS.script, payload);
          if (state.calls === 0) continue;
          reached = true;
          expect(res.body).not.toContain('commandz');
          expect([route.method, route.url, [400, 500].includes(res.statusCode)]).toEqual([route.method, route.url, true]);
          expect(res.json().message).toMatch(/^Could not .+ If it keeps failing, contact an administrator with reference [0-9a-f-]{36}\.$/);
          break;
        }
        if (!reached) unreached.push(`${route.method} ${route.url}`);
      }
    } finally {
      state.fail = false;
    }
    expect(unreached).toEqual([]);
  });
});
