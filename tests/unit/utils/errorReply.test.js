import { describe, it, expect, afterEach } from '@jest/globals';
import Fastify from 'fastify';
import { sendError } from '../../../src/utils/errorReply.js';

async function buildApp(statusCode) {
  const logs = [];
  const app = Fastify({
    logger: { level: 'error', stream: { write: (line) => logs.push(JSON.parse(line)) } },
    genReqId: () => 'ref-123'
  });
  app.get('/fail', async (request, reply) => {
    const err = new Error('AQL: collection not found: commandz [node 10.0.3.7:8529]');
    return statusCode ? sendError(request, reply, err, 'list the commands', statusCode) : sendError(request, reply, err, 'list the commands');
  });
  await app.ready();
  return { app, logs };
}

describe('sendError', () => {
  let app;

  afterEach(async () => {
    await app.close();
  });

  it('sends a generic 400 with a hint and the request id, and logs the real error', async () => {
    let logs;
    ({ app, logs } = await buildApp());

    const res = await app.inject({ method: 'GET', url: '/fail' });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({
      error: 'Bad Request',
      message: 'Could not list the commands. Check the values in your request and try again. ' +
        'If it keeps failing, contact an administrator with reference ref-123.'
    });
    expect(res.body).not.toContain('commandz');

    const entry = logs.find((l) => l.msg === 'Failed to list the commands');
    expect(entry.reference).toBe('ref-123');
    expect(entry.reqId).toBe('ref-123');
    expect(entry.err.message).toContain('commandz');
  });

  it('sends a generic 500 for server problems', async () => {
    ({ app } = await buildApp(500));

    const res = await app.inject({ method: 'GET', url: '/fail' });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: 'Internal Server Error',
      message: 'Could not list the commands because of a server problem. Try again later. ' +
        'If it keeps failing, contact an administrator with reference ref-123.'
    });
  });
});
