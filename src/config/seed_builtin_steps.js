export const BUILTIN_STEPS = [
  {
    step_type: "SECTION",
    step_display_name: "Section",
    palette_category: "Organization",
    enable_disable: "ENABLE",
    comp: "section-element",
    category: "organization",
    path: "sections",
    is_nestable: true
  },
  {
    step_type: "PROCEDURE_SECTION",
    step_display_name: "Procedure",
    palette_category: "Organization",
    enable_disable: "ENABLE",
    comp: "run-procedure-element",
    category: "organization",
    path: "procedure_sections",
    is_nestable: true
  },
  {
    step_type: "PARAGRAPH",
    step_display_name: "Paragraph",
    palette_category: "Organization",
    enable_disable: "ENABLE",
    comp: "paragraph-element",
    category: "organization",
    path: "paragraphs",
    is_nestable: false
  },
  {
    step_type: "VERIFICATION_ITEM",
    step_display_name: "Verification Item",
    palette_category: "V&V",
    enable_disable: "ENABLE",
    comp: "verification-item-element",
    category: "non_executable",
    path: "vi_steps",
    is_nestable: false
  },
  {
    step_type: "VERIFICATION_ITEM_STATUS",
    step_display_name: "Verification Item Status",
    palette_category: "V&V",
    enable_disable: "ENABLE",
    comp: "verification-item-status-element",
    category: "executable",
    path: "vi_status_steps",
    is_nestable: false
  },
  {
    step_type: "VENUE_CONFIG_MANUAL",
    step_display_name: "Venue Configuration",
    palette_category: "Venues",
    enable_disable: "ENABLE",
    comp: "venue-config-element",
    category: "executable",
    path: "venue_config_steps",
    is_nestable: false
  },
  {
    step_type: "QUERY_EVR",
    step_display_name: "Query EVR",
    palette_category: "Telemetry",
    enable_disable: "ENABLE",
    comp: "queryevr-element",
    category: "executable",
    path: "query_evr_steps",
    is_nestable: false
  },
  {
    step_type: "VERIFY_EHA",
    step_display_name: "Verify EHA",
    palette_category: "Telemetry",
    enable_disable: "ENABLE",
    comp: "verify-eha-element",
    category: "executable",
    path: "verify_eha_steps",
    is_nestable: false
  },
  {
    step_type: "WAIT_EHA",
    step_display_name: "Wait EHA",
    palette_category: "Telemetry",
    enable_disable: "ENABLE",
    comp: "wait-eha-element",
    category: "executable",
    path: "wait_eha_steps",
    is_nestable: false
  },
  {
    step_type: "WAIT_EVR",
    step_display_name: "Wait EVR",
    palette_category: "Telemetry",
    enable_disable: "ENABLE",
    comp: "wait-evr-element",
    category: "executable",
    path: "wait_evr_steps",
    is_nestable: false
  },
  {
    step_type: "CMD",
    step_display_name: "Cmd",
    palette_category: "Commands",
    enable_disable: "ENABLE",
    comp: "cmd-element",
    category: "executable",
    path: "cmd_steps",
    is_nestable: false
  },
  {
    step_type: "CMD_FILE",
    step_display_name: "Cmd File",
    palette_category: "Commands",
    enable_disable: "ENABLE",
    comp: "cmd-file-element",
    category: "executable",
    path: "cmd_file_steps",
    is_nestable: false
  },
  {
    step_type: "CMD_SCMF",
    step_display_name: "Cmd SCMF",
    palette_category: "Commands",
    enable_disable: "ENABLE",
    comp: "cmd-scmf-element",
    category: "executable",
    path: "cmd_scmf_steps",
    is_nestable: false
  },
  {
    step_type: "CMD_SSE",
    step_display_name: "Cmd SSE",
    palette_category: "Commands",
    enable_disable: "ENABLE",
    comp: "cmd-sse-element",
    category: "executable",
    path: "cmd_sse_steps",
    is_nestable: false
  },
  {
    step_type: "GDS_MANUAL",
    step_display_name: "Manual GDS",
    palette_category: "Manual",
    enable_disable: "ENABLE",
    comp: "manual-gds-element",
    category: "executable",
    path: "gds_steps",
    is_nestable: false
  },
  {
    step_type: "MANUAL_INPUT",
    step_display_name: "Manual Input",
    palette_category: "Manual",
    enable_disable: "ENABLE",
    comp: "manual-input-element",
    category: "executable",
    path: "manual_input_steps",
    is_nestable: false
  },
  {
    step_type: "MANUAL_VERIFICATION",
    step_display_name: "Manual Verification",
    palette_category: "Manual",
    enable_disable: "ENABLE",
    comp: "manual-verification-element",
    category: "executable",
    path: "manual_verification_steps",
    is_nestable: false
  },
  {
    step_type: "ENVIRONMENT_MANUAL",
    step_display_name: "Environment",
    palette_category: "Manual",
    enable_disable: "ENABLE",
    comp: "environment-element",
    category: "executable",
    path: "environment_steps",
    is_nestable: false
  },
  {
    step_type: "WAIT",
    step_display_name: "Wait",
    palette_category: "Manual",
    enable_disable: "ENABLE",
    comp: "wait-element",
    category: "executable",
    path: "wait_steps",
    is_nestable: false
  },
  {
    step_type: "BUS_1553",
    step_display_name: "Wait/Verify 1553",
    palette_category: "Telemetry",
    enable_disable: "ENABLE",
    comp: "bus-1553-element",
    category: "executable",
    path: "bus_1553_steps",
    is_nestable: false
  },
  {
    step_type: "CUSTOM_SCRIPT",
    step_display_name: "Custom Script",
    palette_category: "Commands",
    enable_disable: "ENABLE",
    comp: "custom-script-element",
    category: "executable",
    path: "custom_script_steps",
    is_nestable: false
  },
  {
    step_type: "MANUAL_EIP",
    step_display_name: "EIP",
    palette_category: "Manual",
    enable_disable: "ENABLE",
    comp: "eip-element",
    category: "executable",
    path: "manual_eip_steps",
    is_nestable: false
  },
  {
    step_type: "WAIT_DATA_PRODUCTS",
    step_display_name: "Wait DP",
    palette_category: "Telemetry",
    enable_disable: "ENABLE",
    comp: "wait-dp-element",
    category: "executable",
    path: "wait_data_products_steps",
    is_nestable: false
  },
  {
    step_type: "LIST_DATA_PRODUCTS",
    step_display_name: "List DP",
    palette_category: "Telemetry",
    enable_disable: "ENABLE",
    comp: "list-dp-element",
    category: "executable",
    path: "list_data_products_steps",
    is_nestable: false
  },
  {
    step_type: "TIME_REFERENCE",
    step_display_name: "Time Reference",
    palette_category: "Telemetry",
    enable_disable: "ENABLE",
    comp: "time-reference-element",
    category: "executable",
    path: "time_reference_steps",
    is_nestable: false
  }
];
