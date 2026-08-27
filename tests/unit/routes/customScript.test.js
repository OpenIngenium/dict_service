import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import crypto from 'crypto';
import customScriptRoutes from '../../../src/routes/customScript.js';
import { buildTestApp, createMockDb, makeCursor } from '../mocks/testHelpers.js';

const BASE = '/api/v4/custom_scripts';

function script(overrides = {}) {
  return {
    script_path: '/scripts/a.py',
    script_name: 'a',
    description: 'desc',
    status: 'ACTIVE',
    ...overrides
  };
}

function savedScript(overrides = {}) {
  return {
    _key: 'k1',
    _id: 'custom_script/k1',
    _rev: 'r1',
    script_id: 'sid-1',
    spec_hash: 'hash',
    script_path: '/scripts/a.py',
    script_name: 'a',
    status: 'ACTIVE',
    ...overrides
  };
}

describe('customScript routes', () => {
  let app;
  let db;

  beforeEach(async () => {
    db = createMockDb();
    app = await buildTestApp(customScriptRoutes, { db });
  });

  afterEach(async () => {
    await app.close();
  });

  describe('POST create', () => {
    it('creates scripts with generated script_id + spec_hash (201)', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] })); // no existing paths
      db.collections.custom_script.saveAll.mockImplementation(async (docs) =>
        docs.map((d) => ({ new: d }))
      );

      const res = await app.inject({ method: 'POST', url: BASE, payload: [script()] });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body[0].script_id).toMatch(/[0-9a-f-]{36}/);
      const expectedHash = crypto.createHash('sha256').update(JSON.stringify(script())).digest('hex');
      expect(body[0].spec_hash).toBe(expectedHash);
    });

    it('skips existence check when no script_path present (201)', async () => {
      db.collections.custom_script.saveAll.mockImplementation(async (docs) =>
        docs.map((d) => ({ new: { ...d, script_id: d.script_id } }))
      );

      const res = await app.inject({
        method: 'POST',
        url: BASE,
        payload: [script({ script_path: undefined })]
      });

      expect(res.statusCode).toBe(201);
      expect(db.query).not.toHaveBeenCalled();
    });

    it('returns 400 on duplicate script_path within the request', async () => {
      const res = await app.inject({
        method: 'POST',
        url: BASE,
        payload: [script(), script()]
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toContain('Duplicate script_path');
    });

    it('returns 400 when a script_path already exists in the DB', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: ['/scripts/a.py'] }));

      const res = await app.inject({ method: 'POST', url: BASE, payload: [script()] });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toContain('already exist');
    });

    it('returns 400 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'POST', url: BASE, payload: [script()] });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('GET list', () => {
    it('applies exact filters and reads fullCount', async () => {
      db.query.mockResolvedValueOnce(
        makeCursor({ all: [savedScript()], extra: { stats: { fullCount: 4 } } })
      );

      const res = await app.inject({
        method: 'GET',
        url: `${BASE}?script_path=/scripts/a.py&script_name=a&description=d&status=ACTIVE`
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['x-total-count']).toBe('4');
    });

    it('applies wildcard filters and falls back to length', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [savedScript()] }));

      const res = await app.inject({
        method: 'GET',
        url: `${BASE}?wild=true&script_name=a&sort=DESC`
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['x-total-count']).toBe('1');
    });

    it('returns 400 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'GET', url: BASE });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('GET by id', () => {
    it('returns the script when found', async () => {
      db.collections.custom_script.byExample.mockResolvedValue(makeCursor({ next: savedScript() }));

      const res = await app.inject({ method: 'GET', url: `${BASE}/sid-1` });

      expect(res.statusCode).toBe(200);
      expect(res.json().script_id).toBe('sid-1');
    });

    it('returns 404 when not found', async () => {
      db.collections.custom_script.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({ method: 'GET', url: `${BASE}/none` });

      expect(res.statusCode).toBe(404);
    });

    it('returns 400 on error', async () => {
      db.collections.custom_script.byExample.mockRejectedValue(new Error('boom'));

      const res = await app.inject({ method: 'GET', url: `${BASE}/sid-1` });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('PATCH update', () => {
    it('updates without changing script_path (recomputes spec_hash)', async () => {
      db.collections.custom_script.byExample.mockResolvedValue(makeCursor({ next: savedScript() }));
      db.collections.custom_script.update.mockResolvedValue({
        new: savedScript({ script_name: 'renamed' })
      });
      db.query.mockResolvedValue(makeCursor({ all: [] })); // step_palette update

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/sid-1`,
        payload: { script_name: 'renamed' }
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().script_name).toBe('renamed');
    });

    it('updates with a new script_path when no conflict exists', async () => {
      db.collections.custom_script.byExample.mockResolvedValue(makeCursor({ next: savedScript() }));
      db.query.mockResolvedValue(makeCursor({ all: [] })); // conflict check + step_palette
      db.collections.custom_script.update.mockResolvedValue({
        new: savedScript({ script_path: '/scripts/b.py' })
      });

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/sid-1`,
        payload: { script_path: '/scripts/b.py' }
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().script_path).toBe('/scripts/b.py');
    });

    it('returns 400 when the new script_path conflicts', async () => {
      db.collections.custom_script.byExample.mockResolvedValue(makeCursor({ next: savedScript() }));
      db.query.mockResolvedValueOnce(makeCursor({ all: ['other-id'] })); // conflict

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/sid-1`,
        payload: { script_path: '/scripts/b.py' }
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toContain('already exists');
    });

    it('returns 404 when the script is missing', async () => {
      db.collections.custom_script.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/sid-1`,
        payload: { script_name: 'x' }
      });

      expect(res.statusCode).toBe(404);
    });

    it('returns 400 on error', async () => {
      db.collections.custom_script.byExample.mockRejectedValue(new Error('boom'));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/sid-1`,
        payload: { script_name: 'x' }
      });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('DELETE', () => {
    it('deletes the script (204)', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] })); // no step_palette refs
      db.collections.custom_script.byExample.mockResolvedValue(makeCursor({ next: savedScript() }));
      db.collections.custom_script.remove.mockResolvedValue({});

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/sid-1` });

      expect(res.statusCode).toBe(204);
    });

    it('returns 409 when step palette entries reference the script', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: ['sid-1'] }));

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/sid-1` });

      expect(res.statusCode).toBe(409);
      expect(res.json().message).toContain('Cannot delete');
    });

    it('returns 404 when the script is missing', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] }));
      db.collections.custom_script.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/sid-1` });

      expect(res.statusCode).toBe(404);
    });

    it('returns 400 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/sid-1` });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('POST bulk_query', () => {
    it('returns matching scripts', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [savedScript()] }));

      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/bulk_query`,
        payload: ['sid-1']
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toHaveLength(1);
    });

    it('returns 400 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({
        method: 'POST',
        url: `${BASE}/bulk_query`,
        payload: ['sid-1']
      });

      expect(res.statusCode).toBe(400);
    });
  });
});
