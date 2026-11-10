import { describe, it, expect, afterEach } from '@jest/globals';
import healthRoutes from '../../../src/routes/health.js';
import { buildTestApp } from '../mocks/testHelpers.js';

describe('health route', () => {
  let app;

  afterEach(async () => {
    if (app) await app.close();
  });

  it('returns service status OK', async () => {
    app = await buildTestApp(healthRoutes);

    const res = await app.inject({ method: 'GET', url: '/api/v4/health' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'OK' });
  });
});
