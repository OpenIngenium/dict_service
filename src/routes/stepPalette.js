import {
	getBuiltInStepsSchema,
	updateBuiltInStepSchema,
	getCustomStepsSchema,
	createCustomStepsSchema,
	getCustomStepByIdSchema,
	updateCustomStepSchema,
	deleteCustomStepSchema,
	bulkQueryCustomStepsSchema
} from '../schemas/stepPaletteSchema.js';


// Fixed element map fields for custom steps (always the same values)
const CUSTOM_STEP_ELEMENT_MAP = {
	comp: 'custom-script-element',
	category: 'executable',
	path: 'custom_script_steps',
	is_nestable: false
};

function augmentCustomStep(step) {
	return { ...step, ...CUSTOM_STEP_ELEMENT_MAP };
}

export default async function stepPaletteRoutes(fastify, options) {

	const collection = fastify.db.collection('step_palette');

	// GET /step_palette/built_in
	fastify.get('/step_palette/built_in', {
		schema: getBuiltInStepsSchema,
		preHandler: fastify.authenticate,
		handler: async (request, reply) => {
			try {
				const { step_type, display_name, enable_disable } = request.query;
				
				// Build AQL filter conditions
				const filters = [];
				const bindVars = {};
				
				// Filter for built-in steps (they have valid step_type from enum)
				if (step_type) {
					filters.push('doc.step_type == @step_type');
					bindVars.step_type = step_type;
				} else {
					// If no step_type specified, return all built-in steps (those with step_type field)
					filters.push('doc.step_type != null');
				}
				
				if (display_name) {
					filters.push('LIKE(doc.step_display_name, @display_name, true)');
					bindVars.display_name = `%${display_name}%`;
				}
				
				if (enable_disable) {
					filters.push('doc.enable_disable == @enable_disable');
					bindVars.enable_disable = enable_disable;
				}
				
				const aql = `
					FOR doc IN ${collection.name}
					FILTER ${filters.join(' AND ')}
					RETURN doc
				`;
				
				const cursor = await fastify.db.query(aql, bindVars);
				const builtInSteps = await cursor.all();
				return builtInSteps;
			} catch (error) {
				fastify.log.error(error);
				reply.code(500).send({
					error: 'Internal Server Error',
					message: error.message
				});
			}
		}
	});

	// PATCH /step_palette/built_in/{step_type}
	fastify.patch('/step_palette/built_in/:step_type', {
		schema: updateBuiltInStepSchema,
		preHandler: fastify.authenticate,
		handler: async (request, reply) => {
			try {
				const { step_type } = request.params;
				const updateFields = request.body;
				
				// Build update query
				const aql = `
					FOR doc IN ${collection.name}
					FILTER doc.step_type == @step_type
					UPDATE doc WITH @updateFields IN ${collection.name}
					RETURN NEW
				`;
				
				const bindVars = {
					step_type,
					updateFields
				};
				
				const cursor = await fastify.db.query(aql, bindVars);
				const results = await cursor.all();
				
				if (results.length === 0) {
					return reply.code(404).send({
						error: 'Not Found',
						message: `Built-in step with type '${step_type}' not found`
					});
				}
				
				return results[0];
			} catch (error) {
				fastify.log.error(error);
				reply.code(500).send({
					error: 'Internal Server Error',
					message: error.message
				});
			}
		}
	});

	// GET /step_palette/custom
	fastify.get('/step_palette/custom', {
		schema: getCustomStepsSchema,
		preHandler: fastify.authenticate,
		handler: async (request, reply) => {
			try {
				const { sort, limit = 20, offset = 0, wild = false, display_name } = request.query;
				
				// Build filter conditions
				const filters = ['doc.step_id != null']; // Custom steps have step_id
				const bindVars = { limit, offset };
				
				if (display_name) {
					if (wild) {
						// Search optimized (broader matching)
						filters.push('LIKE(doc.step_display_name, @display_name, true)');
						bindVars.display_name = `%${display_name}%`;
					} else {
						// Typeahead optimized (starts with)
						filters.push('LIKE(doc.step_display_name, @display_name, true)');
						bindVars.display_name = `${display_name}%`;
					}
				}
				
				// Build sort clause
				const sortClause = sort ? `SORT doc.step_display_name ${sort}` : '';
				
				// Get total count
				const countAql = `
					FOR doc IN ${collection.name}
					FILTER ${filters.join(' AND ')}
					COLLECT WITH COUNT INTO total
					RETURN total
				`;
				// Count query only needs display_name bind var if it exists, not limit/offset
				const countBindVars = display_name ? { display_name: bindVars.display_name } : {};
				const countCursor = await fastify.db.query(countAql, countBindVars);
				const totalCount = (await countCursor.all())[0] || 0;
				
				// Get paginated results
				const aql = `
					FOR doc IN ${collection.name}
					FILTER ${filters.join(' AND ')}
					${sortClause}
					LIMIT @offset, @limit
					RETURN doc
				`;
				
				const cursor = await fastify.db.query(aql, bindVars);
				const customSteps = await cursor.all();
				
				// Set x-total-count header
				reply.header('x-total-count', totalCount);
				
				return customSteps.map(augmentCustomStep);
			} catch (error) {
				fastify.log.error(error);
				reply.code(500).send({
					error: 'Internal Server Error',
					message: error.message
				});
			}
		}
	});

	// POST /step_palette/custom
	fastify.post('/step_palette/custom', {
		schema: createCustomStepsSchema,
		preHandler: fastify.authenticate,
		handler: async (request, reply) => {
			try {
				const customSteps = request.body;
				
				// Validate that we have an array
				if (!Array.isArray(customSteps) || customSteps.length === 0) {
					return reply.code(400).send({
						error: 'Bad Request',
						message: 'Request body must be a non-empty array of custom steps'
					});
				}
				
				// Check for duplicate step_ids in the request
				const stepIds = customSteps.map(step => step.step_id);
				const duplicates = stepIds.filter((id, index) => stepIds.indexOf(id) !== index);
				if (duplicates.length > 0) {
					return reply.code(400).send({
						error: 'Bad Request',
						message: `Duplicate step_ids found in request: ${duplicates.join(', ')}`
					});
				}
				
				// Check if any step_ids already exist
				const existingCheckAql = `
					FOR doc IN ${collection.name}
					FILTER doc.step_id IN @stepIds
					RETURN doc.step_id
				`;
				const existingCursor = await fastify.db.query(existingCheckAql, { stepIds });
				const existingIds = await existingCursor.all();
				
				if (existingIds.length > 0) {
					return reply.code(400).send({
						error: 'Bad Request',
						message: `Custom steps with these step_ids already exist: ${existingIds.join(', ')}`
					});
				}
				
				// Fetch step_hash and step_path from custom_script collection for each step_id
				const customScriptCollection = fastify.db.collection('custom_script');
				const scriptQuery = `
					FOR doc IN ${customScriptCollection.name}
					FILTER doc.script_id IN @stepIds
					RETURN { script_id: doc.script_id, hash: doc.hash, script_path: doc.script_path, spec_hash: doc.spec_hash }
				`;
				const scriptCursor = await fastify.db.query(scriptQuery, { stepIds });
				const scriptData = await scriptCursor.all();
				
				// Create a map for quick lookup
				const scriptMap = new Map(scriptData.map(s => [s.script_id, { step_hash: s.hash, step_path: s.script_path, spec_hash: s.spec_hash }]));
				
				// Check if all step_ids exist in custom_script
				const missingScriptIds = stepIds.filter(id => !scriptMap.has(id));
				if (missingScriptIds.length > 0) {
					return reply.code(400).send({
						error: 'Bad Request',
						message: `Custom scripts not found for these script_ids: ${missingScriptIds.join(', ')}`
					});
				}
				
				// Augment custom steps with step_hash and step_path from custom_script
				const augmentedSteps = customSteps.map(step => ({
					...step,
					step_hash: scriptMap.get(step.step_id).step_hash,
					step_path: scriptMap.get(step.step_id).step_path,
					spec_hash: scriptMap.get(step.step_id).spec_hash
				}));
				
				// Insert the custom steps
				const insertAql = `
					FOR step IN @augmentedSteps
					INSERT step INTO ${collection.name}
					RETURN NEW
				`;
				
				const cursor = await fastify.db.query(insertAql, { augmentedSteps });
				const createdSteps = await cursor.all();
				
				return reply.code(201).send(createdSteps.map(augmentCustomStep));
			} catch (error) {
				fastify.log.error(error);
				reply.code(500).send({
					error: 'Internal Server Error',
					message: error.message
				});
			}
		}
	});

	// GET /step_palette/custom/{step_id}
	fastify.get('/step_palette/custom/:step_id', {
		schema: getCustomStepByIdSchema,
		preHandler: fastify.authenticate,
		handler: async (request, reply) => {
			try {
				const { step_id } = request.params;
				
				const aql = `
					FOR doc IN ${collection.name}
					FILTER doc.step_id == @step_id
					RETURN doc
				`;
				
				const cursor = await fastify.db.query(aql, { step_id });
				const results = await cursor.all();
				
				if (results.length === 0) {
					return reply.code(404).send({
						error: 'Not Found',
						message: `Custom step with id '${step_id}' not found`
					});
				}
				
				return augmentCustomStep(results[0]);
			} catch (error) {
				fastify.log.error(error);
				reply.code(500).send({
					error: 'Internal Server Error',
					message: error.message
				});
			}
		}
	});

	// PATCH /step_palette/custom/{step_id}
	fastify.patch('/step_palette/custom/:step_id', {
		schema: updateCustomStepSchema,
		preHandler: fastify.authenticate,
		handler: async (request, reply) => {
			try {
				const { step_id } = request.params;
				const updateFields = request.body;
				
				// Build update query
				const aql = `
					FOR doc IN ${collection.name}
					FILTER doc.step_id == @step_id
					UPDATE doc WITH @updateFields IN ${collection.name}
					RETURN NEW
				`;
				
				const bindVars = {
					step_id,
					updateFields
				};
				
				const cursor = await fastify.db.query(aql, bindVars);
				const results = await cursor.all();
				
				if (results.length === 0) {
					return reply.code(404).send({
						error: 'Not Found',
						message: `Custom step with id '${step_id}' not found`
					});
				}
				
				return augmentCustomStep(results[0]);
			} catch (error) {
				fastify.log.error(error);
				reply.code(500).send({
					error: 'Internal Server Error',
					message: error.message
				});
			}
		}
	});

	// DELETE /step_palette/custom/{step_id}
	fastify.delete('/step_palette/custom/:step_id', {
		schema: deleteCustomStepSchema,
		preHandler: fastify.authenticate,
		handler: async (request, reply) => {
			try {
				const { step_id } = request.params;
				
				// Delete the custom step
				const aql = `
					FOR doc IN ${collection.name}
					FILTER doc.step_id == @step_id
					REMOVE doc IN ${collection.name}
					RETURN OLD
				`;
				
				const cursor = await fastify.db.query(aql, { step_id });
				const results = await cursor.all();
				
				if (results.length === 0) {
					return reply.code(404).send({
						error: 'Not Found',
						message: `Custom step with id '${step_id}' not found`
					});
				}
				
				return reply.code(204).send();
			} catch (error) {
				fastify.log.error(error);
				reply.code(500).send({
					error: 'Internal Server Error',
					message: error.message
				});
			}
		}
	});

	// POST /step_palette/custom/bulk_query
	fastify.post('/step_palette/custom/bulk_query', {
		schema: bulkQueryCustomStepsSchema,
		preHandler: fastify.authenticate,
		handler: async (request, reply) => {
			const step_ids = request.body;
			try {
				const query = `
					FOR doc IN ${collection.name}
						FILTER doc.step_id IN @step_ids
						RETURN doc
				`;

				const cursor = await fastify.db.query(query, { step_ids });
				const customSteps = await cursor.all();

				return customSteps;
			} catch (error) {
				fastify.log.error(error);
				reply.code(400).send({
					error: 'Bad Request',
					message: error.message
				});
			}
		}
	});
}