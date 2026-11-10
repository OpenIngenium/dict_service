import { jest } from '@jest/globals';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import Fastify from 'fastify';

// Shared, mutable state consumed by the mocked arangojs Database constructor.
const state = { conn: null };

jest.unstable_mockModule('arangojs', () => ({
  Database: jest.fn(() => state.conn)
}));

const { default: arangoPlugin } = await import('../../../src/plugins/arangodb.js');
const { BUILTIN_STEPS } = await import('../../../src/config/seed_builtin_steps.js');

function makeCursor(all) {
  return { all: jest.fn().mockResolvedValue(all) };
}

/**
 * Build a mocked arango connection.
 * @param {object} opts
 * @param {boolean} opts.dbExists       whether ARANGO_DB_NAME is already present
 * @param {boolean} opts.withClose      whether the main db exposes close()
 * @param {boolean} opts.listFails      make systemDb.listDatabases reject
 * @param {Array}   opts.existingSteps  step_palette docs already in the DB
 */
function buildConn({
  dbExists = false,
  withClose = true,
  listFails = false,
  existingSteps = [{ step_type: 'CMD' }, { step_type: 'STALE' }, { step_type: 'STALE2' }]
} = {}) {
  const systemDb = {
    listDatabases: jest.fn(() =>
      listFails
        ? Promise.reject(new Error('list failed'))
        : Promise.resolve(dbExists ? ['project_config'] : [])
    ),
    createDatabase: jest.fn().mockResolvedValue({})
  };

  const collections = {};
  const getCollection = (name) => {
    if (!collections[name]) {
      collections[name] = {
        name,
        exists: jest.fn().mockResolvedValue(name !== 'dictionary'), // dictionary missing -> created
        create: jest.fn().mockResolvedValue({}),
        ensureIndex: jest.fn().mockResolvedValue({}),
        save: jest.fn((step) => {
          if (step.step_type === 'SECTION') {
            return Promise.reject({ errorNum: 1210 }); // unique constraint -> skipped
          }
          if (step.step_type === 'PARAGRAPH') {
            return Promise.reject({ errorNum: 9999, message: 'save failed' }); // logged
          }
          return Promise.resolve({});
        })
      };
    }
    return collections[name];
  };

  const query = jest.fn(async (aql, bindVars = {}) => {
    if (aql.includes('!= null')) {
      return makeCursor(existingSteps); // existing built-in steps
    }
    if (aql.includes('REMOVE')) {
      if (bindVars.step_type === 'STALE2') {
        throw new Error('remove failed'); // exercise removal catch branch
      }
      return makeCursor([]);
    }
    return makeCursor([]); // UPDATE and everything else
  });

  const mainDb = { collection: jest.fn(getCollection), query };
  if (withClose) mainDb.close = jest.fn();

  const conn = {
    database: jest.fn((name) => (name === '_system' ? systemDb : mainDb))
  };

  return { conn, systemDb, mainDb, collections };
}

describe('arangodb plugin', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
    state.conn = null;
  });

  it('creates the database, missing collections, indexes, and syncs built-in steps', async () => {
    const ctx = buildConn({ dbExists: false, withClose: true });
    state.conn = ctx.conn;

    app = Fastify({ logger: false });
    await app.register(arangoPlugin);
    await app.ready();

    // Database created because it was absent
    expect(ctx.systemDb.createDatabase).toHaveBeenCalledWith('project_config');
    // Missing 'dictionary' collection created; existing ones not re-created
    expect(ctx.collections.dictionary.create).toHaveBeenCalled();
    expect(ctx.collections.command.create).not.toHaveBeenCalled();
    // Indexes ensured
    expect(ctx.collections.step_palette.ensureIndex).toHaveBeenCalled();
    // Existing step 'CMD' updated via AQL; new steps inserted via save
    expect(ctx.mainDb.query).toHaveBeenCalled();
    expect(ctx.collections.step_palette.save).toHaveBeenCalled();
    // db decorated
    expect(app.db).toBe(ctx.mainDb);

    // Insert path was taken for every seed step except the existing 'CMD'
    const savedTypes = ctx.collections.step_palette.save.mock.calls.map((c) => c[0].step_type);
    expect(savedTypes).toContain('PROCEDURE_SECTION');
    expect(savedTypes).not.toContain('CMD');
    expect(savedTypes.length).toBe(BUILTIN_STEPS.length - 1);
  });

  it('preserves existing built-in enable_disable status during startup sync', async () => {
    const ctx = buildConn({
      dbExists: true,
      existingSteps: [{ step_type: 'CMD', enable_disable: 'DISABLE' }]
    });
    state.conn = ctx.conn;

    app = Fastify({ logger: false });
    await app.register(arangoPlugin);
    await app.ready();

    const updateCall = ctx.mainDb.query.mock.calls.find(([aql]) => aql.includes('UPDATE doc WITH @updates'));
    expect(updateCall).toBeDefined();
    expect(updateCall[1].updates).not.toHaveProperty('enable_disable');
  });

  it('preserves existing built-in palette_category during startup sync', async () => {
    const ctx = buildConn({
      dbExists: true,
      existingSteps: [{ step_type: 'CMD', palette_category: 'Custom Category' }]
    });
    state.conn = ctx.conn;

    app = Fastify({ logger: false });
    await app.register(arangoPlugin);
    await app.ready();

    const updateCall = ctx.mainDb.query.mock.calls.find(([aql]) => aql.includes('UPDATE doc WITH @updates'));
    expect(updateCall).toBeDefined();
    expect(updateCall[1].updates).not.toHaveProperty('palette_category');
  });

  it('preserves existing built-in step_display_name during startup sync', async () => {
    const ctx = buildConn({
      dbExists: true,
      existingSteps: [{ step_type: 'CMD', step_display_name: 'Custom Name' }]
    });
    state.conn = ctx.conn;

    app = Fastify({ logger: false });
    await app.register(arangoPlugin);
    await app.ready();

    const updateCall = ctx.mainDb.query.mock.calls.find(([aql]) => aql.includes('UPDATE doc WITH @updates'));
    expect(updateCall).toBeDefined();
    expect(updateCall[1].updates).not.toHaveProperty('step_display_name');
  });

  it('does not create the database when it already exists and closes without close()', async () => {
    const ctx = buildConn({ dbExists: true, withClose: false });
    state.conn = ctx.conn;

    app = Fastify({ logger: false });
    await app.register(arangoPlugin);
    await app.ready();

    expect(ctx.systemDb.createDatabase).not.toHaveBeenCalled();

    // Closing exercises the onClose hook with an undefined close() (optional chaining)
    await app.close();
    app = undefined;
  });

  it('throws when the initial connection/setup fails', async () => {
    const ctx = buildConn({ listFails: true });
    state.conn = ctx.conn;

    const failApp = Fastify({ logger: false });
    await expect(failApp.register(arangoPlugin).ready()).rejects.toThrow(
      /Failed to connect to ArangoDB/
    );
    await failApp.close();
  });
});
