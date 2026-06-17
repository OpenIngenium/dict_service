import fp from 'fastify-plugin';
import { Database } from 'arangojs';
import {
  ARANGO_URL,
  ARANGO_DB_NAME,
  ARANGO_USERNAME,
  ARANGO_PASSWORD,
  COLLECTION_NAMES
} from '../config/env.js';
import { BUILTIN_STEPS } from '../config/seed_builtin_steps.js';

async function arangoPlugin(fastify, options) {
  fastify.log.info('Initializing ArangoDB connection...');

  const arangoConn = new Database({
    url: ARANGO_URL,
    auth: {
      username: ARANGO_USERNAME,
      password: ARANGO_PASSWORD,
    },
  });

  try {
    const systemDb = arangoConn.database('_system');
    const dbList = await systemDb.listDatabases();

    if (!dbList.includes(ARANGO_DB_NAME)) {
      fastify.log.info(`Database '${ARANGO_DB_NAME}' does not exist. Creating it...`);
      await systemDb.createDatabase(ARANGO_DB_NAME);
      fastify.log.info(`Database '${ARANGO_DB_NAME}' created successfully.`);
    }

    const db = arangoConn.database(ARANGO_DB_NAME);

    // Ensure collections exist
    const collectionNames = COLLECTION_NAMES;
    for (const name of collectionNames) {
      const collection = db.collection(name);
      const exists = await collection.exists();
      if (!exists) {
        fastify.log.info(`Collection '${name}' does not exist. Creating it...`);
        await collection.create();
        fastify.log.info(`Collection '${name}' created successfully.`);
      } else {
        fastify.log.info(`Collection '${name}' already exists.`);
      }
    }

    // Ensure indexes on key fields to optimize query performance and enforce uniqueness
    const indexDefinitions = [
      {
        collection: 'dictionary',
        fields: ['dictionary_type', 'dictionary_version'],
        unique: true,
        sparse: false
      },
      {
        collection: 'command',
        fields: ['dictionary_type', 'dictionary_version', 'command_stem'],
        unique: true,
        sparse: true
      },
      {
        collection: 'evr',
        fields: ['dictionary_type', 'dictionary_version', 'evr_id', 'evr_name'],
        unique: true,
        sparse: true
      },
      {
        collection: 'channel',
        fields: ['dictionary_type', 'dictionary_version', 'channel_id', 'channel_name'],
        unique: true,
        sparse: true
      },
      {
        collection: 'mil1553',
        fields: ['dictionary_type', 'dictionary_version', 'mil1553_name'],
        unique: true,
        sparse: true
      },
      {
        collection: 'vnv',
        fields: ['vi_id'],
        unique: true,
        sparse: true
      },
      {
        collection: 'custom_script',
        fields: ['script_id'],
        unique: true,
        sparse: true
      },
      {
        collection: 'custom_script',
        fields: ['script_path'],
        unique: true,
        sparse: true
      },
      {
        collection: 'step_palette',
        fields: ['step_type'],
        unique: true,
        sparse: true
      },
      {
        collection: 'step_palette',
        fields: ['step_id'],
        unique: true,
        sparse: true
      }
    ];

    for (const def of indexDefinitions) {
      fastify.log.info(
        `Ensuring index on ${def.collection}: [${def.fields.join(', ')}] (unique=${def.unique})`
      );
      await db.collection(def.collection).ensureIndex({
        type: 'persistent',
        fields: def.fields,
        unique: def.unique,
        sparse: def.sparse
      });
    }

    // Sync built-in steps with seed file (upsert logic)
    // This allows adding, removing, or modifying steps in the seed file
    const stepPaletteCollection = db.collection('step_palette');
    
    fastify.log.info(`Syncing ${BUILTIN_STEPS.length} built-in steps from seed file...`);
    
    // Get existing built-in steps from database
    const existingStepsQuery = await db.query(`
      FOR doc IN step_palette
      FILTER doc.step_type != null
      RETURN doc
    `);
    const existingSteps = await existingStepsQuery.all();
    const existingStepTypes = new Set(existingSteps.map(s => s.step_type));
    const seedStepTypes = new Set(BUILTIN_STEPS.map(s => s.step_type));
    
    let added = 0;
    let updated = 0;
    let skipped = 0;
    let removed = 0;
    
    // Upsert each step from seed file
    for (const step of BUILTIN_STEPS) {
      try {
        if (existingStepTypes.has(step.step_type)) {
          // Update existing step
          const aql = `
            FOR doc IN step_palette
            FILTER doc.step_type == @step_type
            UPDATE doc WITH @updates IN step_palette
            RETURN NEW
          `;
          await db.query(aql, {
            step_type: step.step_type,
            updates: {
              step_display_name: step.step_display_name,
              palette_category: step.palette_category,
              enable_disable: step.enable_disable,
              comp: step.comp,
              category: step.category,
              path: step.path,
              is_nestable: step.is_nestable
            }
          });
          updated++;
        } else {
          // Insert new step
          await stepPaletteCollection.save(step);
          added++;
        }
      } catch (err) {
        // Skip if error (e.g., race condition)
        if (err.errorNum === 1210) {
          skipped++;
        } else {
          fastify.log.error(`Failed to sync step ${step.step_type}: ${err.message}`);
        }
      }
    }
    
    // Remove steps that exist in database but not in seed file
    for (const existingStep of existingSteps) {
      if (!seedStepTypes.has(existingStep.step_type)) {
        try {
          const deleteAql = `
            FOR doc IN step_palette
            FILTER doc.step_type == @step_type
            REMOVE doc IN step_palette
            RETURN OLD
          `;
          await db.query(deleteAql, { step_type: existingStep.step_type });
          removed++;
          fastify.log.info(
            `Removed built-in step '${existingStep.step_type}' (no longer in seed file)`
          );
        } catch (err) {
          fastify.log.error(
            `Failed to remove step ${existingStep.step_type}: ${err.message}`
          );
        }
      }
    }
    
    fastify.log.info(
      `Built-in steps synced: ${added} added, ${updated} updated, ${removed} removed, ${skipped} skipped`
    );

    fastify.decorate('db', db);

    fastify.addHook('onClose', async (instance, done) => {
      fastify.log.info('Closing ArangoDB connection...');
      db.close?.(); // Optional chaining in case close isn't defined
      done();
    });
  } catch (err) {
    fastify.log.error( err, 'Failed to connect to ArangoDB or set up collections');
    throw new Error(`Failed to connect to ArangoDB: ${err.message}`);
  }
}

export default fp(arangoPlugin, {
  name: 'fastify-arangodb',
});
