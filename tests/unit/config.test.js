import { jest } from '@jest/globals';

describe('config/env.js', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  it('falls back to defaults when env vars are unset', async () => {
    // Prevent dotenv from populating process.env from a local .env file so the
    // fallback branches in env.js are genuinely exercised.
    jest.unstable_mockModule('dotenv', () => ({
      default: { config: jest.fn() }
    }));

    delete process.env.APP_PORT;
    delete process.env.APP_HOST;
    delete process.env.NODE_ENV;
    delete process.env.LOG_LEVEL;
    delete process.env.ARANGO_URL;
    delete process.env.ARANGO_DB_NAME;
    delete process.env.ARANGO_USERNAME;
    delete process.env.ARANGO_PASSWORD;

    const env = await import('../../src/config/env.js');

    expect(env.APP_PORT).toBe(5000);
    expect(env.APP_HOST).toBe('0.0.0.0');
    expect(env.NODE_ENV).toBe('production');
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.ARANGO_URL).toBe('http://localhost:8529');
    expect(env.ARANGO_DB_NAME).toBe('project_config');
    expect(env.ARANGO_USERNAME).toBe('');
    expect(env.ARANGO_PASSWORD).toBe('');
    expect(env.COLLECTION_NAMES).toContain('dictionary');
  });

  it('uses provided env vars when set', async () => {
    process.env.APP_PORT = '8080';
    process.env.APP_HOST = '127.0.0.1';
    process.env.NODE_ENV = 'development';
    process.env.LOG_LEVEL = 'debug';
    process.env.ARANGO_URL = 'http://db:8529';
    process.env.ARANGO_DB_NAME = 'custom';
    process.env.ARANGO_USERNAME = 'root';
    process.env.ARANGO_PASSWORD = 'secret';
    process.env.PUBLIC_PEM = 'pem-value';

    const env = await import('../../src/config/env.js');

    expect(env.APP_PORT).toBe('8080');
    expect(env.APP_HOST).toBe('127.0.0.1');
    expect(env.NODE_ENV).toBe('development');
    expect(env.LOG_LEVEL).toBe('debug');
    expect(env.ARANGO_URL).toBe('http://db:8529');
    expect(env.ARANGO_DB_NAME).toBe('custom');
    expect(env.ARANGO_USERNAME).toBe('root');
    expect(env.ARANGO_PASSWORD).toBe('secret');
    expect(env.PUBLIC_PEM).toBe('pem-value');
  });
});

describe('seed_builtin_steps.js', () => {
  it('exports a non-empty list of well-formed built-in steps', async () => {
    const { BUILTIN_STEPS } = await import('../../src/config/seed_builtin_steps.js');
    expect(Array.isArray(BUILTIN_STEPS)).toBe(true);
    expect(BUILTIN_STEPS.length).toBeGreaterThan(0);
    for (const step of BUILTIN_STEPS) {
      expect(typeof step.step_type).toBe('string');
      expect(typeof step.step_display_name).toBe('string');
      expect(typeof step.comp).toBe('string');
      expect(typeof step.is_nestable).toBe('boolean');
    }
    const stepTypes = BUILTIN_STEPS.map((s) => s.step_type);
    expect(new Set(stepTypes).size).toBe(stepTypes.length);
  });
});

describe('schemas', () => {
  it('imports all schema modules and exposes expected exports', async () => {
    const health = await import('../../src/schemas/healthSchema.js');
    const dictionary = await import('../../src/schemas/dictionarySchema.js');
    const dictionaryContent = await import('../../src/schemas/dictionaryContentSchema.js');
    const vnv = await import('../../src/schemas/vnvSchema.js');
    const customScript = await import('../../src/schemas/customScriptSchema.js');
    const stepPalette = await import('../../src/schemas/stepPaletteSchema.js');
    const shared = await import('../../src/schemas/shared_schemas/sharedSchemas.js');

    expect(health.healthCheckSchema.response[200].required).toContain('status');
    expect(dictionary.createDictionarySchema.body.required).toContain('state');
    expect(dictionaryContent.createCommandSchema).toBeDefined();
    expect(vnv.createVerificationItemSchema).toBeDefined();
    expect(customScript.createCustomScriptSchema).toBeDefined();
    expect(stepPalette.getBuiltInStepsSchema).toBeDefined();
    expect(shared.commonErrorResponses[404]).toBeDefined();
    expect(shared.validationErrorSchema.required).toContain('message');
  });
});
