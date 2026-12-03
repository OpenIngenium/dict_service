import { jest } from '@jest/globals';
import Fastify from 'fastify';

/**
 * Create a mock ArangoDB collection with jest.fn() methods.
 */
export function createMockCollection(name) {
  return {
    name,
    byExample: jest.fn(),
    save: jest.fn(),
    saveAll: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    exists: jest.fn(),
    create: jest.fn(),
    ensureIndex: jest.fn()
  };
}

/**
 * Create a mock ArangoDB database object.
 * Collections are lazily created and cached so tests can configure them
 * both before and after they are requested by route registration.
 */
export function createMockDb() {
  const collections = {};
  const db = {
    collections,
    collection: jest.fn((name) => {
      if (!collections[name]) {
        collections[name] = createMockCollection(name);
      }
      return collections[name];
    }),
    query: jest.fn(),
    close: jest.fn()
  };
  return db;
}

/**
 * Build a mock AQL cursor.
 * @param {object} opts
 * @param {Array}  opts.all   Resolved value for cursor.all()
 * @param {*}      opts.next  Resolved value for cursor.next()
 * @param {object} opts.extra Value exposed on cursor.extra
 */
export function makeCursor({ all = [], next = null, extra = undefined } = {}) {
  return {
    all: jest.fn().mockResolvedValue(all),
    next: jest.fn().mockResolvedValue(next),
    extra
  };
}

/**
 * Build a Fastify instance with the route plugin under test.
 * The ArangoDB and auth collaborators are injected as mocks so the real
 * business logic in the handlers executes without any real I/O.
 */
export async function buildTestApp(routePlugin, { db, authenticate, requireScope, prefix = '/api/v4' } = {}) {
  const app = Fastify();
  app.decorate('db', db ?? createMockDb());
  app.decorate('authenticate', authenticate ?? (async () => {}));
  app.decorate('requireScope', requireScope ?? (() => async () => {}));
  await app.register(routePlugin, { prefix });
  await app.ready();
  return app;
}
