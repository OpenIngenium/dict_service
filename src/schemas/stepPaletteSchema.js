// src/schemas/stepPaletteSchema.js

import { commonErrorResponses } from './shared_schemas/sharedSchemas.js';

// Schema for PaletteBuiltInStep object
const PaletteBuiltInStep = {
  type: 'object',
  properties: {
    step_type: {
      type: 'string',
      description: 'The Ingenium built in type',
      enum: [
        'MANUAL_INPUT',
        'MANUAL_EIP',
        'VENUE_CONFIG_MANUAL',
        'ENVIRONMENT_MANUAL',
        'GDS_MANUAL',
        'QUERY_EVR',
        'VERIFY_EHA',
        'WAIT_EHA',
        'BUS_1553',
        'WAIT_EVR',
        'LIST_DATA_PRODUCTS',
        'WAIT_DATA_PRODUCTS',
        'CMD',
        'CMD_FILE',
        'CMD_SCMF',
        'CMD_SSE',
        'MANUAL_VERIFICATION',
        'CUSTOM_SCRIPT',
        'WAIT',
        'TIME_REFERENCE',
        'SECTION',
        'PROCEDURE_SECTION',
        'PARAGRAPH',
        'VERIFICATION_ITEM',
        'VERIFICATION_ITEM_STATUS',
      ],
    },
    step_display_name: {
      type: 'string',
      description: 'The display name for a given step',
    },
    palette_category: {
      type: 'string',
      description: 'The catagory or header for the step (e.g. Telemetry)',
    },
    enable_disable: {
      type: 'string',
      description: 'Whether the step is enabled in the palette (used primarily for builtins which can\'t be deleted)',
      enum: ['ENABLE', 'DISABLE'],
    },
    comp: {
      type: 'string',
      description: 'The component name used to render this step in the UI',
    },
    category: {
      type: 'string',
      description: 'The execution category of the step (e.g. organization, executable, non_executable)',
      enum: ['organization', 'executable', 'non_executable'],
    },
    path: {
      type: 'string',
      description: 'The path key used for routing/storage of this step type',
    },
    is_nestable: {
      type: 'boolean',
      description: 'Whether this step type can contain nested child steps',
    },
  },
};


// Schema for BuiltInStepType
const BuiltInStepType = {
  type: 'object',
  properties: {
    step_type: {
      type: 'string',
      enum: [
        'MANUAL_INPUT',
        'MANUAL_EIP',
        'VENUE_CONFIG_MANUAL',
        'ENVIRONMENT_MANUAL',
        'GDS_MANUAL',
        'QUERY_EVR',
        'VERIFY_EHA',
        'WAIT_EHA',
        'BUS_1553',
        'WAIT_EVR',
        'LIST_DATA_PRODUCTS',
        'WAIT_DATA_PRODUCTS',
        'CMD',
        'CMD_FILE',
        'CMD_SCMF',
        'CMD_SSE',
        'MANUAL_VERIFICATION',
        'CUSTOM_SCRIPT',
        'WAIT',
        'TIME_REFERENCE',
        'SECTION',
        'PROCEDURE_SECTION',
        'PARAGRAPH',
        'VERIFICATION_ITEM',
        'VERIFICATION_ITEM_STATUS',
      ],
    },
  },
};

// Schema for StepType (parameter schema that references BuiltInStepType)
const StepType = {
  type: 'object',
  description: 'Type of built in step',
  required: ['step_type'],
  ...BuiltInStepType
};

// Schema for PaletteBuiltInStepPatch (for partial updates)
const PaletteBuiltInStepPatch = {
  type: 'object',
  properties: {
    step_display_name: {
      type: 'string',
      description: 'The display name for a given step',
    },
    palette_category: {
      type: 'string',
      description: 'The catagory or header for the step (e.g. Telemetry)',
    },
    enable_disable: {
      type: 'string',
      description: 'Whether the step is enabled in the palette (used primarily for builtins which can\'t be deleted)',
      enum: ['ENABLE', 'DISABLE'],
    },
  },
};

// Schema for PaletteCustomStep object
const PaletteCustomStep = {
  type: 'object',
  required: ['step_id'],
  properties: {
    step_id: {
      type: 'string',
      description: 'The custom script id (references custom_script.script_id)',
    },
    step_display_name: {
      type: 'string',
      description: 'The display name for a given step',
    },
    palette_category: {
      type: 'string',
      description: 'The catagory or header for the step (e.g. Telemetry)',
    },
  },
};

// Schema for PaletteCustomStep response (GET responses include fixed element map fields)
const PaletteCustomStepResponse = {
  type: 'object',
  properties: {
    ...PaletteCustomStep.properties,
    step_hash: {
      type: 'string',
      description: 'The hash of the custom script (fetched from custom_script on create)',
    },
    step_path: {
      type: 'string',
      description: 'The path to the custom script (fetched from custom_script on create)',
    },
    spec_hash: {
      type: 'string',
      description: 'SHA-256 hash of the custom script specification (fetched from custom_script on create)',
    },
    comp: {
      type: 'string',
      description: 'The component name used to render this step in the UI (always custom-script-element)',
    },
    category: {
      type: 'string',
      description: 'The execution category of the step (always executable for custom steps)',
      enum: ['executable'],
    },
    path: {
      type: 'string',
      description: 'The path key used for routing/storage of this step type (always custom_script_steps)',
    },
    is_nestable: {
      type: 'boolean',
      description: 'Whether this step type can contain nested child steps (always false for custom steps)',
    },
  },
};

// Schema for PaletteCustomStepPatch (for partial updates)
const PaletteCustomStepPatch = {
  type: 'object',
  properties: {
    step_display_name: {
      type: 'string',
      description: 'The display name for a given step',
    },
    palette_category: {
      type: 'string',
      description: 'The catagory or header for the step (e.g. Telemetry)',
    },
  },
};

// Schema for GET /step_palette/built_in/
export const getBuiltInStepsSchema = {
  summary: 'Get a list of all built in steps contained in the step palette',
  description: 'Get a list of all built in steps contained in the step palette',
  tags: ['Palette'],
  security: [{ bearerAuth: ['basic'] }],
  querystring: {
    type: 'object',
    properties: {
      step_type: {
        description: 'Limits (partial match) the query on step_type of built in steps in the palette',
        ...BuiltInStepType.properties.step_type,
      },
      step_display_name: {
        description: 'Limits (partial match) the query on names of built in steps in the palette',
        type: 'string',
      },
      enable_disable: {
        description: 'Limits (partial match) the query on whether a step is enabled or disabled',
        type: 'string',
        enum: ['ENABLE', 'DISABLE'],
      },
    },
  },
  response: {
    200: {
      description: 'Success. A list of all the built in steps in the palette.',
      type: 'array',
      items: PaletteBuiltInStep,
    },
    ...commonErrorResponses,
  },
};

// Schema for PATCH /step_palette/built_in/{step_type}
export const updateBuiltInStepSchema = {
  summary: 'Update a built in step in the step palette',
  description: 'Update a built in step in the step palette',
  tags: ['Palette'],
  security: [{ bearerAuth: ['config_mgmt'] }],
  params: StepType,
  body: PaletteBuiltInStepPatch,
  response: {
    200: {
      description: 'Success. Step Updated.',
      ...PaletteBuiltInStep,
    },
    ...commonErrorResponses,
  },
};

// Schema for GET /step_palette/custom/
export const getCustomStepsSchema = {
  summary: 'Get a list of all custom steps contained in the step palette',
  description: 'Get a list of all steps contained in the step palette',
  tags: ['Palette'],
  security: [{ bearerAuth: ['basic'] }],
  querystring: {
    type: 'object',
    properties: {
      sort: {
        description: 'Orders the results by element name (alphabetic - ascending/descending)',
        type: 'string',
        enum: ['ASC', 'DESC'],
      },
      limit: {
        description: 'Limit on the number of returned results',
        type: 'integer',
        default: 20,
      },
      offset: {
        description: 'Offset for pagination',
        type: 'integer',
      },
      wild: {
        description: 'Modifies search fields to use search optimized (true) vs. typeahead optimized (false)',
        type: 'boolean',
        default: false,
      },
      step_display_name: {
        description: 'Limits (partial match) the query on steps in the palette',
        type: 'string',
      },
    },
  },
  response: {
    200: {
      description: 'Success. A list of all the custom steps in the palette.',
      headers: {
        'x-total-count': {
          description: 'The total number of steps',
          type: 'integer',
        },
      },
      type: 'array',
      items: PaletteCustomStepResponse,
    },
    ...commonErrorResponses,
  },
};

// Schema for POST /step_palette/custom/
export const createCustomStepsSchema = {
  summary: 'Add custom step(s) to the palette',
  description: 'Add custom step(s) to the palette',
  tags: ['Palette'],
  security: [{ bearerAuth: ['config_mgmt'] }],
  body: {
    type: 'array',
    items: PaletteCustomStep,
  },
  response: {
    201: {
      description: 'Success. Custom Scripts added to the palette.',
      type: 'array',
      items: PaletteCustomStepResponse,
    },
    ...commonErrorResponses,
  },
};

// Schema for GET /step_palette/custom/{step_id}
export const getCustomStepByIdSchema = {
  summary: 'Get a specific custom step in the step palette',
  description: 'Get a specific custom step in the step palette',
  tags: ['Palette'],
  security: [{ bearerAuth: ['basic'] }],
  params: {
    type: 'object',
    required: ['step_id'],
    properties: {
      step_id: {
        description: 'step id to be retrieved',
        type: 'string',
      },
    },
  },
  response: {
    200: {
      description: 'Success. The details of a specific step in the palette.',
      ...PaletteCustomStepResponse,
    },
    ...commonErrorResponses,
  },
};

// Schema for PATCH /step_palette/custom/{step_id}
export const updateCustomStepSchema = {
  summary: 'Update a custom step in the palette',
  description: 'Update a custom step in the palette',
  tags: ['Palette'],
  security: [{ bearerAuth: ['config_mgmt'] }],
  params: {
    type: 'object',
    required: ['step_id'],
    properties: {
      step_id: {
        description: 'step id to be updated',
        type: 'string',
      },
    },
  },
  body: PaletteCustomStepPatch,
  response: {
    200: {
      description: 'Success. Custom Script Dictionary updated.',
      ...PaletteCustomStepResponse,
    },
    ...commonErrorResponses,
  },
};

// Schema for POST /step_palette/custom/bulk_query
export const bulkQueryCustomStepsSchema = {
  summary: 'Queries custom steps based on step ids',
  description: 'Queries custom steps based on step ids. Using POST instead of GET since many ids may need to be sent.',
  tags: ['Palette'],
  security: [{ bearerAuth: ['basic'] }],
  body: {
    description: 'A list of step IDs to query.',
    type: 'array',
    items: { type: 'string' },
  },
  response: {
    200: {
      description: 'Success. Returns custom steps matching the provided IDs.',
      type: 'array',
      items: PaletteCustomStepResponse,
    },
    ...commonErrorResponses,
  },
};

// Schema for DELETE /step_palette/custom/{step_id}
export const deleteCustomStepSchema = {
  summary: 'Delete a custom step in the palette',
  description: 'Delete a custom step in the palette',
  tags: ['Palette'],
  security: [{ bearerAuth: ['config_mgmt'] }],
  params: {
    type: 'object',
    required: ['step_id'],
    properties: {
      step_id: {
        description: 'step id to be deleted',
        type: 'string',
      },
    },
  },
  response: {
    204: {
      description: 'Success. Step in step palette deleted.',
      type: 'null',
    },
    ...commonErrorResponses,
  },
};

