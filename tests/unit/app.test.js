import { jest } from '@jest/globals';
import { describe, it, expect, afterEach } from '@jest/globals';

const flush = () => new Promise((resolve) => setImmediate(resolve));

const envMock = () => ({
  APP_PORT: 5000,
  APP_HOST: '0.0.0.0',
  NODE_ENV: 'test'
});

describe('app.js entrypoint', () => {
  afterEach(() => {
    jest.resetModules();
  });

  it('starts the server and logs startup information', async () => {
    const listen = jest.fn().mockResolvedValue(undefined);
    const log = { info: jest.fn(), error: jest.fn() };

    jest.unstable_mockModule('../../src/server.js', () => ({ default: { listen, log } }));
    jest.unstable_mockModule('../../src/config/env.js', () => envMock());

    await import('../../src/app.js');
    await flush();

    expect(listen).toHaveBeenCalledWith({ port: 5000, host: '0.0.0.0' });
    expect(log.info).toHaveBeenCalledTimes(2);
    expect(log.error).not.toHaveBeenCalled();
  });

  it('logs the error and exits with code 1 when listen fails', async () => {
    jest.resetModules();
    const listen = jest.fn().mockRejectedValue(new Error('port in use'));
    const log = { info: jest.fn(), error: jest.fn() };
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {});

    jest.unstable_mockModule('../../src/server.js', () => ({ default: { listen, log } }));
    jest.unstable_mockModule('../../src/config/env.js', () => envMock());

    await import('../../src/app.js');
    await flush();

    expect(log.error).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);

    exit.mockRestore();
  });
});
