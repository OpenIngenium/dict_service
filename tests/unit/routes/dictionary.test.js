import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import dictionaryRoutes from '../../../src/routes/dictionary.js';
import { buildTestApp, createMockDb, makeCursor } from '../mocks/testHelpers.js';

const BASE = '/api/v4/dictionaries/flight/versions';

function fullDict(overrides = {}) {
  return {
    _key: 'k1',
    _id: 'dictionary/k1',
    _rev: 'r1',
    dictionary_type: 'flight',
    dictionary_version: '1.0.0',
    dictionary_description: 'desc',
    state: 'PUBLISHED',
    creation_date: '2024-01-01T00:00:00.000Z',
    ...overrides
  };
}

describe('dictionary routes', () => {
  let app;
  let db;

  beforeEach(async () => {
    db = createMockDb();
    app = await buildTestApp(dictionaryRoutes, { db });
  });

  afterEach(async () => {
    await app.close();
  });

  describe('POST create', () => {
    it('creates a new dictionary (201/200)', async () => {
      db.query
        .mockResolvedValueOnce(makeCursor({ next: null })) // duplicate check
        .mockResolvedValueOnce(makeCursor({ all: [fullDict()] })); // insert

      const res = await app.inject({
        method: 'POST',
        url: BASE,
        payload: { dictionary_version: '1.0.0', state: 'PUBLISHED', dictionary_description: 'desc' }
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().dictionary_info.dictionary_version).toBe('1.0.0');
    });

    it('returns 409 when the dictionary already exists', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ next: 'existing-key' }));

      const res = await app.inject({
        method: 'POST',
        url: BASE,
        payload: { dictionary_version: '1.0.0', state: 'PUBLISHED' }
      });

      expect(res.statusCode).toBe(409);
      expect(res.json().message).toContain('already exists');
    });

    it('returns 400 when the query throws', async () => {
      db.query.mockRejectedValueOnce(new Error('db down'));

      const res = await app.inject({
        method: 'POST',
        url: BASE,
        payload: { dictionary_version: '1.0.0', state: 'PUBLISHED' }
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toMatch(/^Could not create the dictionary version\. Check the values in your request/);
      expect(res.body).not.toContain('db down');
    });
  });

  describe('GET list', () => {
    it('returns items and x-total-count from fullCount, applying filters/sort_by', async () => {
      db.query.mockResolvedValueOnce(
        makeCursor({ all: [fullDict()], extra: { stats: { fullCount: 7 } } })
      );

      const res = await app.inject({
        method: 'GET',
        url: `${BASE}?state_filter=PUBLISHED&description_filter=desc&sort_by=CREATION_DATE&sort=DESC`
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['x-total-count']).toBe('7');
      expect(res.json()).toHaveLength(1);
    });

    it('falls back to items length when fullCount is absent (default sort_by)', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [fullDict(), fullDict()] }));

      const res = await app.inject({ method: 'GET', url: BASE });

      expect(res.statusCode).toBe(200);
      expect(res.headers['x-total-count']).toBe('2');
    });

    it('maps unknown sort_by to the default field', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] }));

      const res = await app.inject({ method: 'GET', url: `${BASE}?sort_by=STATE` });

      expect(res.statusCode).toBe(200);
    });

    it('returns 400 when the query throws', async () => {
      db.query.mockRejectedValueOnce(new Error('list failed'));

      const res = await app.inject({ method: 'GET', url: BASE });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toMatch(/^Could not list the dictionary versions\./);
      expect(res.body).not.toContain('list failed');
    });
  });

  describe('GET by version', () => {
    it('returns the dictionary when found', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: fullDict() }));

      const res = await app.inject({ method: 'GET', url: `${BASE}/1.0.0` });

      expect(res.statusCode).toBe(200);
      expect(res.json().dictionary_version).toBe('1.0.0');
    });

    it('returns 404 when not found', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({ method: 'GET', url: `${BASE}/9.9.9` });

      expect(res.statusCode).toBe(404);
    });

    it('returns 400 on error', async () => {
      db.collections.dictionary.byExample.mockRejectedValue(new Error('boom'));

      const res = await app.inject({ method: 'GET', url: `${BASE}/1.0.0` });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('PATCH update', () => {
    it('updates description and state', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: fullDict() }));
      db.collections.dictionary.update.mockResolvedValue({
        new: fullDict({ dictionary_description: 'new', state: 'RETIRED' })
      });

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/1.0.0`,
        payload: { dictionary_description: 'new', state: 'RETIRED' }
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().dictionary_info.state).toBe('RETIRED');
    });

    it('updates with an empty body (no fields provided)', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: fullDict() }));
      db.collections.dictionary.update.mockResolvedValue({ new: fullDict() });

      const res = await app.inject({ method: 'PATCH', url: `${BASE}/1.0.0`, payload: {} });

      expect(res.statusCode).toBe(200);
      expect(db.collections.dictionary.update).toHaveBeenCalledWith('k1', {}, { returnNew: true });
    });

    it('returns 404 when the dictionary does not exist', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/1.0.0`,
        payload: { state: 'RETIRED' }
      });

      expect(res.statusCode).toBe(404);
    });

    it('returns 400 on error', async () => {
      db.collections.dictionary.byExample.mockRejectedValue(new Error('boom'));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BASE}/1.0.0`,
        payload: { state: 'RETIRED' }
      });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('DELETE', () => {
    it('deletes the dictionary and related content (204)', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: fullDict() }));
      db.query.mockResolvedValue(makeCursor({}));
      db.collections.dictionary.remove.mockResolvedValue({});

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/1.0.0` });

      expect(res.statusCode).toBe(204);
      expect(db.query).toHaveBeenCalledTimes(6);
      expect(db.collections.dictionary.remove).toHaveBeenCalledWith('k1');
    });

    it('returns 404 when the dictionary does not exist', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: null }));

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/1.0.0` });

      expect(res.statusCode).toBe(404);
    });

    it('returns 404 when removal reports document not found', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: fullDict() }));
      db.query.mockResolvedValue(makeCursor({}));
      db.collections.dictionary.remove.mockRejectedValue(new Error('document not found'));

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/1.0.0` });

      expect(res.statusCode).toBe(404);
      expect(res.json().message).toContain('was not found during deletion');
    });

    it('returns 500 on a generic error', async () => {
      db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: fullDict() }));
      db.query.mockRejectedValue(new Error('unexpected'));

      const res = await app.inject({ method: 'DELETE', url: `${BASE}/1.0.0` });

      expect(res.statusCode).toBe(500);
      expect(res.json().message).toMatch(/^Could not delete the dictionary version because of a server problem\./);
      expect(res.body).not.toContain('unexpected');
    });
  });
});
