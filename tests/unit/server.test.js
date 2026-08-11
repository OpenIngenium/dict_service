import { jest } from '@jest/globals';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

function buildConn() {
  const collection = () => ({
    exists: jest.fn().mockResolvedValue(true),
    create: jest.fn().mockResolvedValue({}),
    ensureIndex: jest.fn().mockResolvedValue({}),
    save: jest.fn().mockResolvedValue({})
  });
  const mainDb = {
    collection: jest.fn(collection),
    query: jest.fn().mockResolvedValue({ all: jest.fn().mockResolvedValue([]) }),
    close: jest.fn()
  };
  const systemDb = {
    listDatabases: jest.fn().mockResolvedValue(['project_config']),
    createDatabase: jest.fn().mockResolvedValue({})
  };
  return { database: jest.fn((name) => (name === '_system' ? systemDb : mainDb)) };
}

jest.unstable_mockModule('arangojs', () => ({ Database: jest.fn(() => buildConn()) }));

process.env.PUBLIC_PEM = 'unit-test-secret';
process.env.NODE_ENV = 'test';

const { default: fastify } = await import('../../src/server.js');

// Attach helper routes to exercise the global error handler across its branches.
fastify.get('/__boom', async () => {
  throw new Error('kaboom');
});
fastify.get('/__teapot', async () => {
  const err = new Error('teapot');
  err.statusCode = 418;
  err.name = 'TeapotError';
  throw err;
});
fastify.post(
  '/__validate',
  { schema: { body: { type: 'object', required: ['x'], properties: { x: { type: 'string' } } } } },
  async () => ({ ok: true })
);

describe('server.js', () => {
  beforeAll(async () => {
    await fastify.ready();
  });

  afterAll(async () => {
    process.env.NODE_ENV = 'test';
    await fastify.close();
  });

  it('serves the health route', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/api/v4/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'OK' });
  });

  it('handles an unexpected 500 error (non-development)', async () => {
    process.env.NODE_ENV = 'test';
    const res = await fastify.inject({ method: 'GET', url: '/__boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toMatchObject({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred'
    });
  });

  it('exposes the raw message for 500 errors in development mode', async () => {
    process.env.NODE_ENV = 'development';
    const res = await fastify.inject({ method: 'GET', url: '/__boom' });
    process.env.NODE_ENV = 'test';
    expect(res.statusCode).toBe(500);
    expect(res.json().message).toBe('kaboom');
  });

  it('preserves custom status codes and error names', async () => {
    const res = await fastify.inject({ method: 'GET', url: '/__teapot' });
    expect(res.statusCode).toBe(418);
    expect(res.json()).toMatchObject({
      statusCode: 418,
      error: 'TeapotError',
      message: 'teapot'
    });
  });

  it('formats validation errors with details', async () => {
    const res = await fastify.inject({ method: 'POST', url: '/__validate', payload: {} });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error).toBe('Validation Error');
    expect(Array.isArray(body.details)).toBe(true);
  });

  it('serves the swagger specification and UI', async () => {
    const spec = await fastify.inject({ method: 'GET', url: '/api-docs/json' });
    expect(spec.statusCode).toBe(200);
    expect(spec.json().info.title).toBe('Project Config Service API');

    const ui = await fastify.inject({ method: 'GET', url: '/api-docs/' });
    expect(ui.statusCode).toBe(200);
  });
});

describe('server.js logger fallback', () => {
  it('defaults the logger to true for unmapped NODE_ENV values', async () => {
    jest.resetModules();
    jest.unstable_mockModule('arangojs', () => ({ Database: jest.fn(() => buildConn()) }));
    process.env.PUBLIC_PEM = 'unit-test-secret';
    process.env.NODE_ENV = 'staging';

    const mod = await import('../../src/server.js');
    await mod.default.ready();
    expect(mod.default.hasDecorator('db')).toBe(true);
    await mod.default.close();

    process.env.NODE_ENV = 'test';
  });
});
