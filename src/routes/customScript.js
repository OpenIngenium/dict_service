import crypto from 'crypto';
import {
  getCustomScriptsSchema,
  createCustomScriptSchema,
  bulkQueryCustomScriptsSchema,
  getCustomScriptByIdSchema,
  updateCustomScriptSchema,
  deleteCustomScriptSchema
} from '../schemas/customScriptSchema.js';
import { sendError } from '../utils/errorReply.js';

export default async function customScriptRoutes(fastify, options) {

  const collection = fastify.db.collection('custom_script')

  // POST /custom_scripts
  fastify.post('/custom_scripts', {
    schema: createCustomScriptSchema,
    onRequest: [fastify.authenticate, fastify.requireScope('config_mgmt')],
    handler: async (request, reply) => {
      const newCustomScripts = request.body;
      try {
        const scriptPaths = newCustomScripts
          .map(script => script.script_path)
          .filter(path => path !== undefined && path !== null);

        const uniquePathsSet = new Set(scriptPaths);
        if (uniquePathsSet.size !== scriptPaths.length) {
          const duplicates = scriptPaths.filter((path, index) => scriptPaths.indexOf(path) !== index);
          return reply.code(400).send({
            error: 'Bad Request',
            message: `Duplicate script_path values in request: ${[...new Set(duplicates)].join(', ')}`
          });
        }

        if (scriptPaths.length > 0) {
          const existingPathsQuery = `
            FOR doc IN ${collection.name}
              FILTER doc.script_path IN @scriptPaths
              RETURN doc.script_path
          `;
          const existingCursor = await fastify.db.query(existingPathsQuery, { scriptPaths: [...uniquePathsSet] });
          const existingPaths = await existingCursor.all();

          if (existingPaths.length > 0) {
            return reply.code(400).send({
              error: 'Bad Request',
              message: `Custom scripts with these script_path values already exist: ${[...new Set(existingPaths)].join(', ')}`
            });
          }
        }

        // Step 1: Generate UUID for script_id and spec_hash for each script
        const scriptsWithIds = newCustomScripts.map(script => {
          const hash = crypto.createHash('sha256');
          hash.update(JSON.stringify(script));
          return {
            ...script,
            script_id: crypto.randomUUID(),
            spec_hash: hash.digest('hex')
          };
        });

        // Step 2: Bulk insert
        const result = await collection.saveAll(scriptsWithIds, { returnNew: true });

        const savedScripts = result.map(r => r.new);
        return reply.code(201).send(savedScripts);

      } catch (error) {
        return sendError(request, reply, error, 'create the custom scripts');
      }
    }
  });

  // GET /custom_scripts
  fastify.get('/custom_scripts', {
    schema: getCustomScriptsSchema,
    onRequest: [fastify.authenticate, fastify.requireScope('basic')],
    handler: async (request, reply) => {
      const {
        sort = 'asc',
        limit = 20,
        offset = 0,
        wild = false,
        script_path,
        script_name,
        description,
        status
      } = request.query;

      try {
        let filters = [];
        let bindVars = {};

        // Helper: add a filter for a field depending on wild mode
        function addFilter(fieldName, value) {
          if (wild) {
            // Wildcard match (case-insensitive)
            filters.push(`CONTAINS(LOWER(TO_STRING(doc.${fieldName})), LOWER(@${fieldName}))`);
          } else {
            // Exact match
            filters.push(`doc.${fieldName} == @${fieldName}`);
          }
          bindVars[fieldName] = value;
        }

        if (script_path) addFilter('script_path', script_path);
        if (script_name) addFilter('script_name', script_name);
        if (description) addFilter('description', description);
        if (status) addFilter('status', status);

        const filterClause = filters.length ? `FILTER ${filters.join(' AND ')}` : '';


        const aqlQuery = `
          FOR doc IN custom_script
            ${filterClause}
            SORT doc.script_name ${sort.toUpperCase()}
            LIMIT @offset, @limit
            RETURN doc
        `;

        const options = { fullCount: true };
        const cursor = await fastify.db.query(aqlQuery, { ...bindVars, limit, offset }, options);
        const items = await cursor.all();

        // `fullCount` gives total count before LIMIT was applied
        const totalCount = cursor.extra?.stats?.fullCount ?? items.length;

        reply.header('x-total-count', totalCount);
        return items;
      } catch (error) {
        return sendError(request, reply, error, 'list the custom scripts');
      }
    }
  });



  // GET /custom_scripts/{script_id}
  fastify.get('/custom_scripts/:script_id', {
    schema: getCustomScriptByIdSchema,
    onRequest: [fastify.authenticate, fastify.requireScope('basic')],
    handler: async (request, reply) => {
      const { script_id } = request.params;
      try {
        const cursor = await collection.byExample({ script_id })
        const customScriptItem = await cursor.next()

        if (!customScriptItem) {
          return reply.code(404).send({
            message: `The requested resource was not found.`
          });
        }

        return customScriptItem;
      } catch (error) {
        return sendError(request, reply, error, 'read the custom script');
      }
    }
  });

  // PATCH /custom_scripts/{script_id}
  fastify.patch('/custom_scripts/:script_id', {
    schema: updateCustomScriptSchema,
    onRequest: [fastify.authenticate, fastify.requireScope('config_mgmt')],
    handler: async (request, reply) => {
      const { script_id } = request.params;
      try {
        const cursor = await collection.byExample({ script_id })
        const existingDoc = await cursor.next()

        if (!existingDoc) {
          return reply.code(404).send({
            message: `Script with ID '${script_id}' not found.`
          });
        }

        // Merge existing doc with updates and generate new spec_hash
        const updatedCustomScript = request.body;
        const { _key, _id, _rev, ...existingFields } = existingDoc;
        const mergedDoc = { ...existingFields, ...updatedCustomScript };
        const { script_id: _, spec_hash: __, ...docDataForHash } = mergedDoc;
        const hash = crypto.createHash('sha256');
        hash.update(JSON.stringify(docDataForHash));
        mergedDoc.spec_hash = hash.digest('hex');

        if (Object.prototype.hasOwnProperty.call(updatedCustomScript, 'script_path') &&
          updatedCustomScript.script_path !== existingDoc.script_path) {
          const existingPathQuery = `
            FOR doc IN ${collection.name}
              FILTER doc.script_path == @script_path && doc.script_id != @script_id
              RETURN doc.script_id
          `;
          const existingPathCursor = await fastify.db.query(existingPathQuery, {
            script_path: mergedDoc.script_path,
            script_id
          });
          const conflictingScripts = await existingPathCursor.all();

          if (conflictingScripts.length > 0) {
            return reply.code(400).send({
              error: 'Bad Request',
              message: `Custom script with script_path '${mergedDoc.script_path}' already exists.`
            });
          }
        }

        // Update custom_script first
        const { new: updatedDoc } = await collection.update(existingDoc._key, mergedDoc, { returnNew: true });

        // Then update step_palette
        const stepPaletteCollection = fastify.db.collection('step_palette');
        const stepPaletteUpdateQuery = `
          FOR doc IN ${stepPaletteCollection.name}
          FILTER doc.step_id == @script_id
          UPDATE doc WITH { step_hash: @step_hash, step_path: @step_path, spec_hash: @spec_hash } IN ${stepPaletteCollection.name}
        `;
        await fastify.db.query(stepPaletteUpdateQuery, { script_id, step_hash: updatedDoc.hash, step_path: updatedDoc.script_path, spec_hash: updatedDoc.spec_hash });

        return updatedDoc;
      } catch (error) {
        return sendError(request, reply, error, 'update the custom script');
      }
    }
  });

  // DELETE /custom_scripts/{script_id}
  fastify.delete('/custom_scripts/:script_id', {
    schema: deleteCustomScriptSchema,
    onRequest: [fastify.authenticate, fastify.requireScope('config_mgmt')],
    handler: async (request, reply) => {
      const { script_id } = request.params;
      try {
        // Check if step_palette entries exist with this script_id
        const stepPaletteCollection = fastify.db.collection('step_palette');
        const stepPaletteQuery = `
          FOR doc IN ${stepPaletteCollection.name}
          FILTER doc.step_id == @script_id
          RETURN doc.step_id
        `;
        const stepPaletteCursor = await fastify.db.query(stepPaletteQuery, { script_id });
        const stepPaletteEntries = await stepPaletteCursor.all();

        if (stepPaletteEntries.length > 0) {
          return reply.code(409).send({
            error: 'Conflict',
            message: `Cannot delete custom script: ${stepPaletteEntries.length} step palette entry(s) reference this script_id`
          });
        }

        // 1. Find document by script_id
        const cursor = await collection.byExample({ script_id })
        const existingDoc = await cursor.next();
        if (!existingDoc) {
          return reply.code(404).send({
            message: `The requested resource was not found.`
          });
        }
        // Step 2: Delete by _key
        await collection.remove(existingDoc._key);

        return reply.code(204).send();
      } catch (error) {
        return sendError(request, reply, error, 'delete the custom script');
      }
    }
  });

  // GET /custom_scripts/bulk_query
  fastify.post('/custom_scripts/bulk_query', {
    schema: bulkQueryCustomScriptsSchema,
    onRequest: [fastify.authenticate, fastify.requireScope('basic')],
    handler: async (request, reply) => {
      const script_ids = request.body;
      try {
        const query = `
          FOR doc IN custom_script
            FILTER doc.script_id IN @script_ids
            RETURN doc
        `;

        const cursor = await fastify.db.query(query, { script_ids });
        const customScriptItems = await cursor.all();

        return customScriptItems;
      } catch (error) {
        return sendError(request, reply, error, 'look up the custom scripts');
      }
    }
  });
}
