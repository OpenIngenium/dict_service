import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import stepPaletteRoutes from '../../../src/routes/stepPalette.js';
import { buildTestApp, createMockDb, makeCursor } from '../mocks/testHelpers.js';

const BUILT_IN = '/api/v4/step_palette/built_in';
const CUSTOM = '/api/v4/step_palette/custom';

function builtInStep(overrides = {}) {
  return {
    step_type: 'MANUAL_INPUT',
    step_display_name: 'Manual Input',
    enable_disable: 'ENABLE',
    comp: 'manual-input-element',
    category: 'executable',
    path: 'manual_input_steps',
    is_nestable: false,
    ...overrides
  };
}

function customStep(overrides = {}) {
  return {
    step_id: 'step-1',
    step_display_name: 'Custom',
    ...overrides
  };
}

describe('stepPalette routes', () => {
  let app;
  let db;

  beforeEach(async () => {
    db = createMockDb();
    app = await buildTestApp(stepPaletteRoutes, { db });
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET built_in', () => {
    it('returns steps filtered by step_type, display_name, enable_disable', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [builtInStep()] }));

      const res = await app.inject({
        method: 'GET',
        url: `${BUILT_IN}?step_type=MANUAL_INPUT&display_name=Manual&enable_disable=ENABLE`
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()[0].step_type).toBe('MANUAL_INPUT');
    });

    it('returns all built-in steps when no filters are supplied', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [builtInStep()] }));

      const res = await app.inject({ method: 'GET', url: BUILT_IN });

      expect(res.statusCode).toBe(200);
    });

    it('returns 500 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'GET', url: BUILT_IN });

      expect(res.statusCode).toBe(500);
    });
  });

  describe('PATCH built_in/:step_type', () => {
    it('updates and returns the built-in step', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [builtInStep({ enable_disable: 'DISABLE' })] }));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BUILT_IN}/MANUAL_INPUT`,
        payload: { enable_disable: 'DISABLE' }
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().enable_disable).toBe('DISABLE');
    });

    it('returns 404 when the built-in step is not found', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] }));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BUILT_IN}/MANUAL_INPUT`,
        payload: { enable_disable: 'DISABLE' }
      });

      expect(res.statusCode).toBe(404);
    });

    it('returns 500 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({
        method: 'PATCH',
        url: `${BUILT_IN}/MANUAL_INPUT`,
        payload: { enable_disable: 'DISABLE' }
      });

      expect(res.statusCode).toBe(500);
    });
  });

  describe('GET custom', () => {
    it('returns paginated custom steps with wildcard search and sort', async () => {
      db.query
        .mockResolvedValueOnce(makeCursor({ all: [5] })) // count
        .mockResolvedValueOnce(makeCursor({ all: [customStep()] })); // rows

      const res = await app.inject({
        method: 'GET',
        url: `${CUSTOM}?display_name=Cus&wild=true&sort=ASC`
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers['x-total-count']).toBe('5');
      expect(res.json()[0].step_id).toBe('step-1');
    });

    it('returns custom steps with typeahead matching and no sort (count fallback 0)', async () => {
      db.query
        .mockResolvedValueOnce(makeCursor({ all: [] })) // count -> 0 fallback
        .mockResolvedValueOnce(makeCursor({ all: [customStep()] }));

      const res = await app.inject({ method: 'GET', url: `${CUSTOM}?display_name=Cus` });

      expect(res.statusCode).toBe(200);
      expect(res.headers['x-total-count']).toBe('0');
    });

    it('returns 500 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'GET', url: CUSTOM });

      expect(res.statusCode).toBe(500);
    });
  });

  describe('POST custom', () => {
    it('creates custom steps (201)', async () => {
      db.query
        .mockResolvedValueOnce(makeCursor({ all: [] })) // existing ids check
        .mockResolvedValueOnce(
          makeCursor({ all: [{ script_id: 'step-1', hash: 'h', script_path: '/p', spec_hash: 's' }] })
        ) // custom_script lookup
        .mockResolvedValueOnce(makeCursor({ all: [customStep()] })); // insert

      const res = await app.inject({ method: 'POST', url: CUSTOM, payload: [customStep()] });

      expect(res.statusCode).toBe(201);
      expect(res.json()[0].step_id).toBe('step-1');
    });

    it('returns 400 for an empty array', async () => {
      const res = await app.inject({ method: 'POST', url: CUSTOM, payload: [] });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toContain('non-empty array');
    });

    it('returns 400 for duplicate step_ids in the request', async () => {
      const res = await app.inject({
        method: 'POST',
        url: CUSTOM,
        payload: [customStep(), customStep()]
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toContain('Duplicate step_ids');
    });

    it('returns 400 when step_ids already exist', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: ['step-1'] }));

      const res = await app.inject({ method: 'POST', url: CUSTOM, payload: [customStep()] });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toContain('already exist');
    });

    it('returns 400 when referenced custom scripts are missing', async () => {
      db.query
        .mockResolvedValueOnce(makeCursor({ all: [] })) // existing ids
        .mockResolvedValueOnce(makeCursor({ all: [] })); // no scripts found

      const res = await app.inject({ method: 'POST', url: CUSTOM, payload: [customStep()] });

      expect(res.statusCode).toBe(400);
      expect(res.json().message).toContain('Custom scripts not found');
    });

    it('returns 500 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'POST', url: CUSTOM, payload: [customStep()] });

      expect(res.statusCode).toBe(500);
    });
  });

  describe('GET custom/:step_id', () => {
    it('returns the custom step', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [customStep()] }));

      const res = await app.inject({ method: 'GET', url: `${CUSTOM}/step-1` });

      expect(res.statusCode).toBe(200);
      expect(res.json().step_id).toBe('step-1');
    });

    it('returns 404 when not found', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] }));

      const res = await app.inject({ method: 'GET', url: `${CUSTOM}/none` });

      expect(res.statusCode).toBe(404);
    });

    it('returns 500 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'GET', url: `${CUSTOM}/step-1` });

      expect(res.statusCode).toBe(500);
    });
  });

  describe('PATCH custom/:step_id', () => {
    it('updates the custom step', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [customStep({ step_display_name: 'New' })] }));

      const res = await app.inject({
        method: 'PATCH',
        url: `${CUSTOM}/step-1`,
        payload: { step_display_name: 'New' }
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().step_display_name).toBe('New');
    });

    it('returns 404 when not found', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] }));

      const res = await app.inject({
        method: 'PATCH',
        url: `${CUSTOM}/step-1`,
        payload: { step_display_name: 'New' }
      });

      expect(res.statusCode).toBe(404);
    });

    it('returns 500 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({
        method: 'PATCH',
        url: `${CUSTOM}/step-1`,
        payload: { step_display_name: 'New' }
      });

      expect(res.statusCode).toBe(500);
    });
  });

  describe('DELETE custom/:step_id', () => {
    it('deletes the custom step (204)', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [customStep()] }));

      const res = await app.inject({ method: 'DELETE', url: `${CUSTOM}/step-1` });

      expect(res.statusCode).toBe(204);
    });

    it('returns 404 when not found', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [] }));

      const res = await app.inject({ method: 'DELETE', url: `${CUSTOM}/step-1` });

      expect(res.statusCode).toBe(404);
    });

    it('returns 500 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({ method: 'DELETE', url: `${CUSTOM}/step-1` });

      expect(res.statusCode).toBe(500);
    });
  });

  describe('POST custom/bulk_query', () => {
    it('returns matching custom steps', async () => {
      db.query.mockResolvedValueOnce(makeCursor({ all: [customStep()] }));

      const res = await app.inject({
        method: 'POST',
        url: `${CUSTOM}/bulk_query`,
        payload: ['step-1']
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toHaveLength(1);
    });

    it('returns 400 on error', async () => {
      db.query.mockRejectedValueOnce(new Error('boom'));

      const res = await app.inject({
        method: 'POST',
        url: `${CUSTOM}/bulk_query`,
        payload: ['step-1']
      });

      expect(res.statusCode).toBe(400);
    });
  });
});
