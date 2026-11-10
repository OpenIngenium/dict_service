import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import dictionaryContentRoutes from '../../../src/routes/dictionaryContent.js';
import { buildTestApp, createMockDb, makeCursor } from '../mocks/testHelpers.js';

const ROOT = '/api/v4/dictionaries/flight/versions/1.0.0';

const RESOURCES = [
  {
    title: 'commands',
    collection: 'command',
    createPath: `${ROOT}/cmds`,
    idField: 'command_stem',
    idValue: 'CMD1',
    createBody: { command_stem: 'CMD1' },
    createBodyNoId: { operations_category: 'OC' },
    listFilters: 'command_stem=CMD1&ops_cat=OC&command_description=D',
    wildFilter: 'wild=true&command_stem=CMD',
    detailPath: `${ROOT}/cmds/CMD1`,
    bulkPath: `${ROOT}/cmds/bulk_query`,
    bulkBody: ['CMD1'],
    detailDoc: { command_stem: 'CMD1', dictionary_type: 'flight', dictionary_version: '1.0.0' }
  },
  {
    title: 'evrs',
    collection: 'evr',
    createPath: `${ROOT}/evrs`,
    idField: 'evr_id',
    idValue: '0x1',
    createBody: { evr_id: '0x1', evr_name: 'E1' },
    createBodyNoId: { evr_name: 'E1' },
    listFilters:
      'evr_id=0x1&evr_name=E1&evr_level=INFO&ops_cat=OC&evr_description=D&evr_message=M',
    wildFilter: 'wild=true&evr_name=E',
    detailPath: `${ROOT}/evrs/E1`,
    bulkPath: `${ROOT}/evrs/bulk_query`,
    bulkBody: ['E1'],
    detailDoc: { evr_name: 'E1', evr_id: '0x1', dictionary_type: 'flight', dictionary_version: '1.0.0' }
  },
  {
    title: 'channels',
    collection: 'channel',
    createPath: `${ROOT}/channels`,
    idField: 'channel_id',
    idValue: 'C1',
    createBody: { channel_id: 'C1', channel_name: 'CH1' },
    createBodyNoId: { channel_name: 'CH1' },
    listFilters: 'channel_name=CH1&description=D&ops_cat=OC&derived=Yes&channel_id=C1',
    wildFilter: 'wild=true&channel_name=CH',
    detailPath: `${ROOT}/channels/CH1`,
    bulkPath: `${ROOT}/channels/bulk_query`,
    bulkBody: ['CH1'],
    detailDoc: {
      channel_name: 'CH1',
      channel_id: 'C1',
      dictionary_type: 'flight',
      dictionary_version: '1.0.0'
    }
  },
  {
    title: 'mil1553',
    collection: 'mil1553',
    createPath: `${ROOT}/mil1553`,
    idField: 'mil1553_name',
    idValue: 'M1',
    createBody: { mil1553_name: 'M1' },
    createBodyNoId: { operations_category: 'OC' },
    listFilters:
      'mil1553_name=M1&ops_cat=OC&description=D&remote_terminal=1&sub_address=2&output_type=INT&transmit_receive=TRANSMIT',
    wildFilter: 'wild=true&mil1553_name=M',
    detailPath: `${ROOT}/mil1553/M1`,
    bulkPath: `${ROOT}/mil1553/bulk_query`,
    bulkBody: ['M1'],
    detailDoc: { mil1553_name: 'M1', dictionary_type: 'flight', dictionary_version: '1.0.0' }
  }
];

describe('dictionaryContent routes', () => {
  let app;
  let db;

  beforeEach(async () => {
    db = createMockDb();
    app = await buildTestApp(dictionaryContentRoutes, { db });
  });

  afterEach(async () => {
    await app.close();
  });

  describe.each(RESOURCES)('$title', (r) => {
    describe('POST create', () => {
      it('creates entries when the dictionary exists (201)', async () => {
        db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: { _key: 'd1' } }));
        db.query.mockResolvedValueOnce(makeCursor({ all: [] })); // duplicate check
        db.collections[r.collection].saveAll.mockResolvedValue([{ new: r.detailDoc }]);

        const res = await app.inject({ method: 'POST', url: r.createPath, payload: [r.createBody] });

        expect(res.statusCode).toBe(201);
      });

      it('skips the duplicate check when no id field is provided (201)', async () => {
        db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: { _key: 'd1' } }));
        db.collections[r.collection].saveAll.mockResolvedValue([{ new: r.detailDoc }]);

        const res = await app.inject({
          method: 'POST',
          url: r.createPath,
          payload: [r.createBodyNoId]
        });

        expect(res.statusCode).toBe(201);
        expect(db.query).not.toHaveBeenCalled();
      });

      it('returns 404 when the dictionary does not exist', async () => {
        db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: null }));

        const res = await app.inject({ method: 'POST', url: r.createPath, payload: [r.createBody] });

        expect(res.statusCode).toBe(404);
      });

      it('returns 409 when a duplicate id exists', async () => {
        db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: { _key: 'd1' } }));
        db.query.mockResolvedValueOnce(makeCursor({ all: [r.idValue] }));

        const res = await app.inject({ method: 'POST', url: r.createPath, payload: [r.createBody] });

        expect(res.statusCode).toBe(409);
      });

      it('returns 400 on error', async () => {
        db.collections.dictionary.byExample.mockResolvedValue(makeCursor({ next: { _key: 'd1' } }));
        db.query.mockResolvedValueOnce(makeCursor({ all: [] }));
        db.collections[r.collection].saveAll.mockRejectedValue(new Error('boom'));

        const res = await app.inject({ method: 'POST', url: r.createPath, payload: [r.createBody] });

        expect(res.statusCode).toBe(400);
      });
    });

    describe('GET list', () => {
      it('applies exact filters and reads fullCount', async () => {
        db.query.mockResolvedValueOnce(
          makeCursor({ all: [r.detailDoc], extra: { stats: { fullCount: 9 } } })
        );

        const res = await app.inject({ method: 'GET', url: `${r.createPath}?${r.listFilters}` });

        expect(res.statusCode).toBe(200);
        expect(res.headers['x-total-count']).toBe('9');
      });

      it('applies wildcard filter and falls back to length', async () => {
        db.query.mockResolvedValueOnce(makeCursor({ all: [r.detailDoc] }));

        const res = await app.inject({ method: 'GET', url: `${r.createPath}?${r.wildFilter}` });

        expect(res.statusCode).toBe(200);
        expect(res.headers['x-total-count']).toBe('1');
      });

      it('returns 400 on error', async () => {
        db.query.mockRejectedValueOnce(new Error('boom'));

        const res = await app.inject({ method: 'GET', url: r.createPath });

        expect(res.statusCode).toBe(400);
      });
    });

    describe('POST bulk_query', () => {
      it('returns matching entries', async () => {
        db.query.mockResolvedValueOnce(makeCursor({ all: [r.detailDoc] }));

        const res = await app.inject({ method: 'POST', url: r.bulkPath, payload: r.bulkBody });

        expect(res.statusCode).toBe(200);
        expect(res.json()).toHaveLength(1);
      });

      it('returns 400 on error', async () => {
        db.query.mockRejectedValueOnce(new Error('boom'));

        const res = await app.inject({ method: 'POST', url: r.bulkPath, payload: r.bulkBody });

        expect(res.statusCode).toBe(400);
      });
    });

    describe('GET by identifier', () => {
      it('returns the entry when found', async () => {
        db.collections[r.collection].byExample.mockResolvedValue(makeCursor({ next: r.detailDoc }));

        const res = await app.inject({ method: 'GET', url: r.detailPath });

        expect(res.statusCode).toBe(200);
      });

      it('returns 404 when not found', async () => {
        db.collections[r.collection].byExample.mockResolvedValue(makeCursor({ next: null }));

        const res = await app.inject({ method: 'GET', url: r.detailPath });

        expect(res.statusCode).toBe(404);
      });

      it('returns 400 on error', async () => {
        db.collections[r.collection].byExample.mockRejectedValue(new Error('boom'));

        const res = await app.inject({ method: 'GET', url: r.detailPath });

        expect(res.statusCode).toBe(400);
      });
    });

    describe('PATCH update', () => {
      it('updates the entry when found', async () => {
        db.collections[r.collection].byExample.mockResolvedValue(makeCursor({ next: { _key: 'k1' } }));
        db.collections[r.collection].update.mockResolvedValue({ new: r.detailDoc });

        const res = await app.inject({ method: 'PATCH', url: r.detailPath, payload: {} });

        expect(res.statusCode).toBe(200);
      });

      it('returns 404 when not found', async () => {
        db.collections[r.collection].byExample.mockResolvedValue(makeCursor({ next: null }));

        const res = await app.inject({ method: 'PATCH', url: r.detailPath, payload: {} });

        expect(res.statusCode).toBe(404);
      });

      it('returns 400 on error', async () => {
        db.collections[r.collection].byExample.mockRejectedValue(new Error('boom'));

        const res = await app.inject({ method: 'PATCH', url: r.detailPath, payload: {} });

        expect(res.statusCode).toBe(400);
      });
    });

    describe('DELETE', () => {
      it('deletes the entry when found (204)', async () => {
        db.collections[r.collection].byExample.mockResolvedValue(makeCursor({ next: { _key: 'k1' } }));
        db.collections[r.collection].remove.mockResolvedValue({});

        const res = await app.inject({ method: 'DELETE', url: r.detailPath });

        expect(res.statusCode).toBe(204);
      });

      it('returns 404 when not found', async () => {
        db.collections[r.collection].byExample.mockResolvedValue(makeCursor({ next: null }));

        const res = await app.inject({ method: 'DELETE', url: r.detailPath });

        expect(res.statusCode).toBe(404);
      });

      it('returns 400 on error', async () => {
        db.collections[r.collection].byExample.mockRejectedValue(new Error('boom'));

        const res = await app.inject({ method: 'DELETE', url: r.detailPath });

        expect(res.statusCode).toBe(400);
      });
    });
  });
});
