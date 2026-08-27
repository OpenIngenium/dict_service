import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import vnvRoutes from '../../../src/routes/vnv.js';
import { buildTestApp, createMockDb, makeCursor } from '../mocks/testHelpers.js';

const BASE = '/api/v4/vnv/vis';

function vi(overrides = {}) {
  return {
    vi_id: 'VI-1',
    vi_name: 'Name',
    vi_owner: 'owner',
    vi_type: 'REQUIREMENT',
    vi_text: 'text',
    vas: ['va1'],
    vacs: ['vac1'],
    ...overrides
  };
}

describe('vnv routes', () => {
  let app;
  let db;

  beforeEach(async () => {
    db = createMockDb();
    app = await buildTestApp(vnvRoutes, { db });
  });

  afterEach(async () => {
    await app.close();
  });

  describe('POST create', () => {
    it('creates verification items (201)', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] })); // no existing
      db.collections.vnv.saveAll.mockResolvedValue([{ new: vi() }]);

      const res = await app.inject({ method: 'POST', url: BASE, payload: [vi()] });

      expect(res.statusCode).toBe(201);
      expect(res.json()[0].vi_id).toBe('VI-1');
    });

    it('skips the duplicate check when no vi_id is supplied', async () => {
      db.collections.vnv.saveAll.mockResolvedValue([{ new: vi({ vi_id: undefined }) }]);

      const res = await app.inject({
        method: 'POST',
        url: BASE,
        payload: [vi({ vi_id: undefined })]
      });

      expect(res.statusCode).toBe(201);
      expect(db.query).not.toHaveBeenCalled();
    });

    it('returns 409 when a vi_id already exists', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: ['VI-1'] }));

      const res = await app.inject({ method: 'POST', url: BASE, payload: [vi()] });

      expect(res.statusCode).toBe(409);
      expect(res.json().message).toContain('already exist');
    });

    it('returns 400 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'POST', url: BASE, payload: [vi()] });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('GET list', () => {
    it('applies exact filters (wild=false) and reads fullCount', async () => {
      db.query.mockResolvedValueOnce(
        makeCursor({ all: [vi()], extra: { stats: { fullCount: 3 } } })
      );

      const res = await app.inject({
        method: 'GET',
        url: `${BASE}?vi_id=VI-1&vi_name=Name&vi_owner=o&vi_type=t&vi_text=x&va_poc=p&vac_name=v`
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['x-total-count']).toBe('3');
    });

    it('applies wildcard filters (wild=true) and falls back to length', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [vi()] }));

      const res = await app.inject({
        method: 'GET',
        url: `${BASE}?wild=true&vi_name=Name&sort=DESC`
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
    it('returns the item when found', async () => {
      db.collections.vnv.byExample.mockResolvedValue(makeCursor({ next: vi() }));

      const res = await app.inject({ method: 'GET', url: `${BASE}/VI-1` });

      expect(res.statusCode).toBe(200);
      expect(res.json().vi_id).toBe('VI-1');
    });

    it('returns 404 when not found', async () => {
      db.collections.vnv.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({ method: 'GET', url: `${BASE}/VI-X` });

      expect(res.statusCode).toBe(404);
    });

    it('returns 400 on error', async () => {
      db.collections.vnv.byExample.mockRejectedValue(new Error('boom'));

      const res = await app.inject({ method: 'GET', url: `${BASE}/VI-1` });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('PATCH update', () => {
    it('updates the item', async () => {
      db.collections.vnv.byExample.mockResolvedValue(makeCursor({ next: vi() }));
      db.collections.vnv.update.mockResolvedValue({ new: vi({ vi_name: 'Updated' }) });

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/VI-1`,
        payload: { vi_name: 'Updated' }
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().vi_name).toBe('Updated');
    });

    it('returns 404 when the item is missing', async () => {
      db.collections.vnv.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/VI-1`,
        payload: { vi_name: 'Updated' }
      });

      expect(res.statusCode).toBe(404);
    });

    it('returns 400 on error', async () => {
      db.collections.vnv.byExample.mockRejectedValue(new Error('boom'));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/VI-1`,
        payload: { vi_name: 'Updated' }
      });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('DELETE', () => {
    it('deletes the item (204)', async () => {
      db.collections.vnv.byExample.mockResolvedValue(makeCursor({ next: vi() }));
      db.collections.vnv.remove.mockResolvedValue({});

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/VI-1` });

      expect(res.statusCode).toBe(204);
    });

    it('returns 404 when the item is missing', async () => {
      db.collections.vnv.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/VI-1` });

      expect(res.statusCode).toBe(404);
    });

    it('returns 400 on error', async () => {
      db.collections.vnv.byExample.mockRejectedValue(new Error('boom'));

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/VI-1` });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('POST bulk', () => {
    it('returns matching items', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [vi()] }));

      const res = await app.inject({ method: 'POST', url: `${BASE}/bulk`, payload: ['VI-1'] });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toHaveLength(1);
    });

    it('returns 400 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'POST', url: `${BASE}/bulk`, payload: ['VI-1'] });

      expect(res.statusCode).toBe(400);
    });
  });
});
