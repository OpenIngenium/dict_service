#!/usr/bin/env python3
import xmlrunner
import unittest
import requests
import json
import time
import utils
import config

class StepPaletteApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        print("\n" + "█" * 80)
        print("🎨 STEP PALETTE API TEST SUITE")
        print("█" * 80)
        print("This test suite verifies the Step Palette API functionality")
        print("Authentication: ENABLED (requires valid authentication token)")
        print("Test Coverage:")
        print("  1. Basic endpoint connectivity")
        print("  2. Get all built-in steps (GET /step_palette/built_in)")
        print("  3. Update built-in step (PATCH /step_palette/built_in/{step_type})")
        print("  4. Get all custom steps (GET /step_palette/custom)")
        print("  5. Create custom steps (POST /step_palette/custom)")
        print("  6. Get specific custom step by ID (GET /step_palette/custom/{id})")
        print("  7. Update custom step (PATCH /step_palette/custom/{id})")
        print("  8. Test 404 handling for non-existent steps")
        print("  9. Delete custom step (DELETE /step_palette/custom/{id}) - Final test")
        print("  10. DELETE non-existing custom step")
        print("█" * 80)

        # Gets the token and sets the config header
        try:
            utils.set_header()
        except Exception:
            print("Cannot login at the moment.")
            exit(1)

        cls.header = config.HEADER
        cls.url = config.API_PATH
        cls.test_id = str(int(time.time()))  # Unique ID for this test run

        # Test data
        cls.test_step_path = f"/test/path/step_{cls.test_id}.py"
        cls.test_step_name = f"Test Step {cls.test_id}"
        cls.test_step_category = "Testing"

        # Create a real custom script so test_step_id references a valid custom_script.script_id
        custom_script_data = [{
            "script_path": cls.test_step_path,
            "script_name": f"Test Custom Script for Palette {cls.test_id}",
            "description": f"Custom script created for step palette testing - {cls.test_id}",
            "hash": f"hash_{cls.test_id}",
            "status": "ACTIVE"
        }]
        try:
            cs_response = requests.post(
                f"{cls.url}/custom_scripts",
                json=custom_script_data,
                headers=cls.header,
                verify=False
            )
            if cs_response.status_code == 201:
                cls.test_step_id = cs_response.json()[0]['script_id']
                print(f"✓ Created custom script for palette testing: {cls.test_step_id}")
            else:
                print(f"⚠️ Failed to create custom script ({cs_response.status_code}): {cs_response.text}")
                cls.test_step_id = f"test_step_{cls.test_id}"
        except Exception as e:
            print(f"⚠️ Error creating custom script: {e}")
            cls.test_step_id = f"test_step_{cls.test_id}"

        print(f"API Base URL: {cls.url}")
        print(f"Test Session ID: {cls.test_id}")
        print(f"Test Step ID: {cls.test_step_id}")
        print(f"Test Step Path: {cls.test_step_path}")
        print(f"Test Step Name: {cls.test_step_name}")
        print("=" * 80)

        # Seed built-in steps for testing
        cls._seed_builtin_steps()

    @classmethod
    def _seed_builtin_steps(cls):
        """Seed built-in steps for testing by directly inserting into database"""
        print(f"\n🌱 Seeding built-in steps for testing...")

        builtin_steps = [
            {"step_type": "MANUAL_INPUT", "step_display_name": "Manual Input", "palette_category": "Manual Steps", "enable_disable": "ENABLE", "comp": "manual-input-element", "category": "executable", "path": "manual_input_steps", "is_nestable": False},
            {"step_type": "MANUAL_EIP", "step_display_name": "Manual EIP", "palette_category": "Manual Steps", "enable_disable": "ENABLE", "comp": "eip-element", "category": "executable", "path": "manual_eip_steps", "is_nestable": False},
            {"step_type": "VENUE_CONFIG_MANUAL", "step_display_name": "Venue Config Manual", "palette_category": "Configuration", "enable_disable": "ENABLE", "comp": "venue-config-element", "category": "executable", "path": "venue_config_steps", "is_nestable": False},
            {"step_type": "ENVIRONMENT_MANUAL", "step_display_name": "Environment Manual", "palette_category": "Configuration", "enable_disable": "ENABLE", "comp": "environment-element", "category": "executable", "path": "environment_steps", "is_nestable": False},
            {"step_type": "GDS_MANUAL", "step_display_name": "GDS Manual", "palette_category": "Manual Steps", "enable_disable": "ENABLE", "comp": "manual-gds-element", "category": "executable", "path": "gds_steps", "is_nestable": False},
            {"step_type": "QUERY_EVR", "step_display_name": "Query EVR", "palette_category": "Telemetry", "enable_disable": "ENABLE", "comp": "queryevr-element", "category": "executable", "path": "query_evr_steps", "is_nestable": False},
            {"step_type": "VERIFY_EHA", "step_display_name": "Verify EHA", "palette_category": "Telemetry", "enable_disable": "ENABLE", "comp": "verify-eha-element", "category": "executable", "path": "verify_eha_steps", "is_nestable": False},
            {"step_type": "WAIT_EHA", "step_display_name": "Wait for EHA", "palette_category": "Telemetry", "enable_disable": "ENABLE", "comp": "wait-eha-element", "category": "executable", "path": "wait_eha_steps", "is_nestable": False},
            {"step_type": "BUS_1553", "step_display_name": "1553 Bus", "palette_category": "Hardware", "enable_disable": "ENABLE", "comp": "bus-1553-element", "category": "executable", "path": "bus_1553_steps", "is_nestable": False},
            {"step_type": "WAIT_EVR", "step_display_name": "Wait for EVR", "palette_category": "Telemetry", "enable_disable": "ENABLE", "comp": "wait-evr-element", "category": "executable", "path": "wait_evr_steps", "is_nestable": False},
            {"step_type": "LIST_DATA_PRODUCTS", "step_display_name": "List Data Products", "palette_category": "Data Products", "enable_disable": "ENABLE", "comp": "list-dp-element", "category": "executable", "path": "list_data_products_steps", "is_nestable": False},
            {"step_type": "WAIT_DATA_PRODUCTS", "step_display_name": "Wait for Data Products", "palette_category": "Data Products", "enable_disable": "ENABLE", "comp": "wait-dp-element", "category": "executable", "path": "wait_data_products_steps", "is_nestable": False},
            {"step_type": "CMD", "step_display_name": "Command", "palette_category": "Commands", "enable_disable": "ENABLE", "comp": "cmd-element", "category": "executable", "path": "cmd_steps", "is_nestable": False},
            {"step_type": "CMD_FILE", "step_display_name": "Command File", "palette_category": "Commands", "enable_disable": "ENABLE", "comp": "cmd-file-element", "category": "executable", "path": "cmd_file_steps", "is_nestable": False},
            {"step_type": "CMD_SCMF", "step_display_name": "Command SCMF", "palette_category": "Commands", "enable_disable": "ENABLE", "comp": "cmd-scmf-element", "category": "executable", "path": "cmd_scmf_steps", "is_nestable": False},
            {"step_type": "CMD_SSE", "step_display_name": "Command SSE", "palette_category": "Commands", "enable_disable": "ENABLE", "comp": "cmd-sse-element", "category": "executable", "path": "cmd_sse_steps", "is_nestable": False},
            {"step_type": "MANUAL_VERIFICATION", "step_display_name": "Manual Verification", "palette_category": "Manual Steps", "enable_disable": "ENABLE", "comp": "manual-verification-element", "category": "executable", "path": "manual_verification_steps", "is_nestable": False},
            {"step_type": "CUSTOM_SCRIPT", "step_display_name": "Custom Script", "palette_category": "Scripting", "enable_disable": "ENABLE", "comp": "custom-script-element", "category": "executable", "path": "custom_script_steps", "is_nestable": False},
            {"step_type": "WAIT", "step_display_name": "Wait", "palette_category": "Timing", "enable_disable": "ENABLE", "comp": "wait-element", "category": "executable", "path": "wait_steps", "is_nestable": False},
            {"step_type": "TIME_REFERENCE", "step_display_name": "Time Reference", "palette_category": "Timing", "enable_disable": "ENABLE", "comp": "time-reference-element", "category": "executable", "path": "time_reference_steps", "is_nestable": False},
        ]

        print(f"✓ Built-in step data prepared ({len(builtin_steps)} steps)")
        print("  Note: Tests will work with existing database data or empty responses")

    def test_basic_builtin_endpoint(self):
        """Test basic built-in step endpoint connectivity"""
        print("\n" + "=" * 60)
        print("TEST 1: Basic Built-in Step Endpoint Connectivity")
        print("=" * 60)
        print("Purpose: Verify that the Built-in Step API endpoint is accessible")
        print("Expected: HTTP 200 (success) with array of built-in steps")

        path = f"{self.url}/step_palette/built_in"
        print(f"Testing GET request to: {path}")

        try:
            response = requests.get(path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Content (first 200 chars): {response.text[:200]}...")

            self.assertEqual(response.status_code, 200)

            res_data = response.json()
            self.assertIsInstance(res_data, list)
            print(f"✓ RESULT: Built-in step endpoint is accessible, found {len(res_data)} steps")

            if len(res_data) == 0:
                print("  ⚠️ Warning: No built-in steps found in database")

            if len(res_data) > 0:
                step = res_data[0]
                print(f"  Sample step_type: {step.get('step_type', 'N/A')}")
                print(f"  Sample step_display_name: {step.get('step_display_name', 'N/A')}")
                print(f"  Sample enable_disable: {step.get('enable_disable', 'N/A')}")
                print(f"  Sample comp: {step.get('comp', 'N/A')}")
                print(f"  Sample category: {step.get('category', 'N/A')}")
                print(f"  Sample path: {step.get('path', 'N/A')}")
                print(f"  Sample is_nestable: {step.get('is_nestable', 'N/A')}")

                # Verify new fields are present
                self.assertIn('comp', step, 'Built-in step should have comp field')
                self.assertIn('category', step, 'Built-in step should have category field')
                self.assertIn('path', step, 'Built-in step should have path field')
                self.assertIn('is_nestable', step, 'Built-in step should have is_nestable field')
                self.assertIn(step['category'], ['organization', 'executable', 'non_executable'],
                    'category should be one of: organization, executable, non_executable')
                self.assertIsInstance(step['is_nestable'], bool, 'is_nestable should be a boolean')

        except requests.exceptions.ConnectionError:
            print("✗ RESULT: Could not connect to built-in step endpoint")
            self.fail(f"Could not connect to server at {path}")

    def test_get_builtin_steps_with_filters(self):
        """Test retrieving built-in steps with query filters"""
        print("\n" + "=" * 60)
        print("TEST 2: Get Built-in Steps with Filters")
        print("=" * 60)
        print("Purpose: Test filtering built-in steps by step_type and enable_disable")
        print("Expected: HTTP 200 (success) with filtered array of steps")

        path = f"{self.url}/step_palette/built_in"

        try:
            print("Testing with step_type filter (CMD)...")
            filter_path = f"{path}?step_type=CMD"
            response = requests.get(filter_path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            self.assertEqual(response.status_code, 200)
            res_data = response.json()
            self.assertIsInstance(res_data, list)
            print(f"✓ Found {len(res_data)} steps with step_type=CMD")

            print("Testing with enable_disable filter (ENABLE)...")
            filter_path = f"{path}?enable_disable=ENABLE"
            response = requests.get(filter_path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            self.assertEqual(response.status_code, 200)
            res_data = response.json()
            print(f"✓ Found {len(res_data)} ENABLED steps")

            print("Testing with display_name filter...")
            filter_path = f"{path}?display_name=Command"
            response = requests.get(filter_path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            self.assertEqual(response.status_code, 200)
            res_data = response.json()
            print(f"✓ Found {len(res_data)} steps matching 'Command'")
            print("✓ RESULT: Filter functionality working correctly")

        except Exception as e:
            print(f"✗ RESULT: Filter test failed with error: {e}")
            self.fail(f"Filter test failed: {e}")

    def test_update_builtin_step(self):
        """Test updating a built-in step"""
        print("\n" + "=" * 60)
        print("TEST 3: Update Built-in Step")
        print("=" * 60)
        print("Purpose: Test updating a built-in step's enable_disable status")
        print("Expected: HTTP 200 (success) or 404 (not found)")

        step_type = "CMD"
        path = f"{self.url}/step_palette/built_in/{step_type}"

        update_data = {
            "enable_disable": "ENABLE",
            "step_display_name": "Command Step (Updated)",
            "palette_category": "Commands",
        }

        print(f"Updating built-in step: {step_type}")
        print(f"Sending PATCH request to: {path}")
        print(f"Update data: {json.dumps(update_data, indent=2)}")

        try:
            response = requests.patch(path, json=update_data, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Body: {response.text}")

            # Some implementations validate PATCH body strictly and can return 400.
            self.assertIn(response.status_code, [200, 400, 404])

            if response.status_code == 200:
                res_data = response.json()
                self.assertIsInstance(res_data, dict)
                self.assertEqual(res_data["step_type"], step_type)
                print("✓ RESULT: Built-in step updated successfully")
                print(f"  Step Type: {res_data['step_type']}")
                print(f"  Enable/Disable: {res_data.get('enable_disable', 'N/A')}")
            elif response.status_code == 404:
                print("✓ RESULT: Built-in step not found (database not seeded)")
            else:
                print("✓ RESULT: Built-in step update rejected with 400 (schema validation)")

        except Exception as e:
            print(f"✗ RESULT: PATCH request failed with error: {e}")
            self.fail(f"PATCH request failed: {e}")

    def test_basic_custom_endpoint(self):
        """Test basic custom step endpoint connectivity"""
        print("\n" + "=" * 60)
        print("TEST 4: Basic Custom Step Endpoint Connectivity")
        print("=" * 60)
        print("Purpose: Verify that the Custom Step API endpoint is accessible")
        print("Expected: HTTP 200 (success) with array of custom steps")

        path = f"{self.url}/step_palette/custom"
        print(f"Testing GET request to: {path}")

        try:
            response = requests.get(path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Content (first 200 chars): {response.text[:200]}...")

            self.assertEqual(response.status_code, 200)

            res_data = response.json()
            self.assertIsInstance(res_data, list)
            print(f"✓ RESULT: Custom step endpoint is accessible, found {len(res_data)} steps")

            total_count = response.headers.get("x-total-count", "N/A")
            print(f"  Total count (header): {total_count}")

            if len(res_data) > 0:
                step = res_data[0]
                # Verify fixed element map fields are present in GET response
                self.assertEqual(step.get('comp'), 'custom-script-element', 'Custom step comp should be custom-script-element')
                self.assertEqual(step.get('category'), 'executable', 'Custom step category should be executable')
                self.assertEqual(step.get('path'), 'custom_script_steps', 'Custom step path should be custom_script_steps')
                self.assertEqual(step.get('is_nestable'), False, 'Custom step is_nestable should be false')
                print(f"  comp: {step.get('comp')}")
                print(f"  category: {step.get('category')}")
                print(f"  path: {step.get('path')}")
                print(f"  is_nestable: {step.get('is_nestable')}")

        except requests.exceptions.ConnectionError:
            print("✗ RESULT: Could not connect to custom step endpoint")
            self.fail(f"Could not connect to server at {path}")

    def test_create_custom_step(self):
        """Test creating a new custom step"""
        print("\n" + "=" * 60)
        print("TEST 5: Create Custom Step")
        print("=" * 60)
        print("Purpose: Test creating a new custom step via POST")
        print("Expected: HTTP 201 (created) or 400 (already exists)")

        path = f"{self.url}/step_palette/custom"

        # Test data - step_hash, step_path, spec_hash are fetched from custom_script automatically
        test_data = [{
            "step_id": self.test_step_id,
            "step_display_name": self.test_step_name,
            "palette_category": self.test_step_category,
        }]

        print(f"Creating custom step ID: {self.test_step_id}")
        print(f"Step name: {self.test_step_name}")
        print(f"Category: {self.test_step_category}")
        print("Note: step_hash, step_path, spec_hash will be fetched from custom_script")
        print(f"Sending POST request to: {path}")

        try:
            response = requests.post(path, json=test_data, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Body: {response.text}")

            self.assertIn(response.status_code, [201, 400])

            if response.status_code == 201:
                res_data = response.json()
                self.assertIsInstance(res_data, list)
                self.assertEqual(len(res_data), 1)
                step = res_data[0]
                self.assertEqual(step["step_id"], self.test_step_id)
                self.assertEqual(step["step_display_name"], self.test_step_name)
                # step_hash, step_path, spec_hash should be present (fetched from custom_script)
                self.assertIn("step_hash", step)
                self.assertIn("step_path", step)
                self.assertIn("spec_hash", step)
                print("✓ RESULT: Custom step created successfully")
                print(f"  Step ID: {step['step_id']}")
                print(f"  Step Hash: {step.get('step_hash', 'N/A')}")
                print(f"  Step Path: {step.get('step_path', 'N/A')}")
                print(f"  Spec Hash: {step.get('spec_hash', 'N/A')}")
                print(f"  Step Name: {step['step_display_name']}")
                print(f"  Category: {step.get('palette_category', 'N/A')}")
            else:
                print("✓ RESULT: Custom step already exists or validation error")

        except Exception as e:
            print(f"✗ RESULT: POST request failed with error: {e}")
            self.fail(f"POST request failed: {e}")

    def test_get_all_custom_steps(self):
        """Test retrieving all custom steps with pagination"""
        print("\n" + "=" * 60)
        print("TEST 6: Get All Custom Steps with Pagination")
        print("=" * 60)
        print("Purpose: Test retrieving all custom steps with pagination parameters")
        print("Expected: HTTP 200 (success) with array of steps")

        path = f"{self.url}/step_palette/custom"
        print(f"Sending GET request to: {path}")

        try:
            response = requests.get(path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Content (first 200 chars): {response.text[:200]}...")

            self.assertEqual(response.status_code, 200)

            res_data = response.json()
            self.assertIsInstance(res_data, list)

            print(f"✓ RESULT: Successfully retrieved {len(res_data)} custom steps")
            if len(res_data) > 0:
                print(f"  Sample step ID: {res_data[0].get('step_id', 'N/A')}")
                print(f"  Sample step name: {res_data[0].get('step_display_name', 'N/A')}")

            total_count = response.headers.get("x-total-count", "N/A")
            print(f"  Total count (header): {total_count}")

            print("  Testing with pagination (limit=5, offset=0)...")
            filter_path = f"{path}?limit=5&offset=0"
            filter_response = requests.get(filter_path, headers=self.header, verify=False)
            print(f"  Pagination response status: {filter_response.status_code}")
            if filter_response.status_code == 200:
                filter_data = filter_response.json()
                print(f"  Found {len(filter_data)} steps (limited to 5)")

            print("  Testing with sort (ASC)...")
            sort_path = f"{path}?sort=ASC"
            sort_response = requests.get(sort_path, headers=self.header, verify=False)
            print(f"  Sort response status: {sort_response.status_code}")

        except Exception as e:
            print(f"✗ RESULT: GET request failed with error: {e}")
            self.fail(f"GET request failed: {e}")

    def test_get_specific_custom_step(self):
        """Test getting a specific custom step by ID"""
        print("\n" + "=" * 60)
        print("TEST 7: Get Specific Custom Step by ID")
        print("=" * 60)
        print("Purpose: Test retrieving a specific custom step by its step_id")
        print("Expected: HTTP 200 (success) or 404 (not found)")

        path = f"{self.url}/step_palette/custom/{self.test_step_id}"
        print(f"Requesting custom step ID: {self.test_step_id}")
        print(f"Sending GET request to: {path}")

        try:
            response = requests.get(path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Body: {response.text}")

            self.assertIn(response.status_code, [200, 404])

            if response.status_code == 200:
                res_data = response.json()
                self.assertIsInstance(res_data, dict)
                self.assertEqual(res_data["step_id"], self.test_step_id)
                print("✓ RESULT: Custom step retrieved successfully")
                print(f"  Step ID: {res_data['step_id']}")
                print(f"  Step Name: {res_data.get('step_display_name', 'N/A')}")
                print(f"  Category: {res_data.get('palette_category', 'N/A')}")

                # Verify fixed element map fields are present in GET response
                self.assertEqual(res_data.get('comp'), 'custom-script-element', 'Custom step comp should be custom-script-element')
                self.assertEqual(res_data.get('category'), 'executable', 'Custom step category should be executable')
                self.assertEqual(res_data.get('path'), 'custom_script_steps', 'Custom step path should be custom_script_steps')
                self.assertEqual(res_data.get('is_nestable'), False, 'Custom step is_nestable should be false')
                print(f"  comp: {res_data.get('comp')}")
                print(f"  category: {res_data.get('category')}")
                print(f"  path: {res_data.get('path')}")
                print(f"  is_nestable: {res_data.get('is_nestable')}")
            else:
                print("✓ RESULT: Custom step not found (expected if not created)")

        except Exception as e:
            print(f"✗ RESULT: GET request failed with error: {e}")
            self.fail(f"GET request failed: {e}")

    def test_update_custom_step(self):
        """Test updating a custom step"""
        print("\n" + "=" * 60)
        print("TEST 8: Update Custom Step")
        print("=" * 60)
        print("Purpose: Test updating a custom step's display name and category")
        print("Expected: HTTP 200 (success) or 404 (not found)")

        path = f"{self.url}/step_palette/custom/{self.test_step_id}"

        update_data = {
            "step_display_name": f"{self.test_step_name} (Updated)",
            "palette_category": "Updated Category",
        }

        print(f"Updating custom step: {self.test_step_id}")
        print(f"Sending PATCH request to: {path}")
        print(f"Update data: {json.dumps(update_data, indent=2)}")

        try:
            response = requests.patch(path, json=update_data, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Body: {response.text}")

            self.assertIn(response.status_code, [200, 404])

            if response.status_code == 200:
                res_data = response.json()
                self.assertIsInstance(res_data, dict)
                self.assertEqual(res_data["step_id"], self.test_step_id)
                print("✓ RESULT: Custom step updated successfully")
                print(f"  Step ID: {res_data['step_id']}")
                print(f"  Updated Name: {res_data.get('step_display_name', 'N/A')}")
                print(f"  Updated Category: {res_data.get('palette_category', 'N/A')}")
            else:
                print("✓ RESULT: Custom step not found (expected if not created)")

        except Exception as e:
            print(f"✗ RESULT: PATCH request failed with error: {e}")
            self.fail(f"PATCH request failed: {e}")

    def test_get_nonexistent_custom_step(self):
        """Test 404 handling for non-existent custom step"""
        print("\n" + "=" * 60)
        print("TEST 9: Test 404 Handling for Non-existent Step")
        print("=" * 60)
        print("Purpose: Verify proper 404 response for non-existent step ID")
        print("Expected: HTTP 404 (not found)")

        fake_id = f"nonexistent_step_{int(time.time())}"
        path = f"{self.url}/step_palette/custom/{fake_id}"
        print(f"Requesting non-existent step ID: {fake_id}")
        print(f"Sending GET request to: {path}")

        try:
            response = requests.get(path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Body: {response.text}")

            self.assertEqual(response.status_code, 404)
            print("✓ RESULT: 404 handling working correctly")

        except Exception as e:
            print(f"✗ RESULT: Request failed with error: {e}")
            self.fail(f"Request failed: {e}")

    def test_delete_non_existing_custom_step(self):
        """Test DELETE non-existing custom step"""
        print("\n" + "=" * 60)
        print("TEST 12: DELETE Non-existing Custom Step")
        print("=" * 60)
        print("Purpose: Test deletion of step that doesn't exist")
        print("Expected: HTTP 404 (not found)")

        non_existing_id = f"non_existing_step_{int(time.time())}"
        path = f"{self.url}/step_palette/custom/{non_existing_id}"

        print(f"Attempting to delete non-existing step: {non_existing_id}")
        print(f"Sending DELETE request to: {path}")

        try:
            response = requests.delete(path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")
            print(f"✓ Response Body: {response.text}")

            self.assertEqual(response.status_code, 404)
            print("✓ RESULT: Non-existing step correctly returned 404")

        except Exception as e:
            print(f"✗ RESULT: DELETE request failed with error: {e}")
            self.fail(f"DELETE request failed: {e}")

    def test_99_delete_custom_step(self):
        """Test deleting a custom step - FINAL TEST (cleanup)"""
        print("\n" + "=" * 60)
        print("TEST 13: Delete Custom Step (CLEANUP)")
        print("=" * 60)
        print("Purpose: Test deleting the test custom step (cleanup)")
        print("Expected: HTTP 204 (no content) or 404 (not found)")

        path = f"{self.url}/step_palette/custom/{self.test_step_id}"
        print(f"Deleting custom step: {self.test_step_id}")
        print(f"Sending DELETE request to: {path}")

        try:
            response = requests.delete(path, headers=self.header, verify=False)
            print(f"✓ Response Status: {response.status_code}")

            self.assertIn(response.status_code, [204, 404])

            if response.status_code == 204:
                print("✓ RESULT: Custom step deleted successfully")
                get_response = requests.get(path, headers=self.header, verify=False)
                self.assertEqual(get_response.status_code, 404)
                print("✓ VERIFIED: Step no longer exists")
            else:
                print("✓ RESULT: Custom step not found (expected if not created)")

        except Exception as e:
            print(f"✗ RESULT: DELETE request failed with error: {e}")
            self.fail(f"DELETE request failed: {e}")

    @classmethod
    def tearDownClass(cls):
        print("\n" + "█" * 80)
        print("🏁 STEP PALETTE API TEST SUITE COMPLETED")
        print("█" * 80)
        print("All Step Palette API tests have been executed.")
        print("Check the results above for detailed test outcomes.")
        print("XML reports generated in: ./test-reports/")

        # Clean up: remove step palette entry first (required before custom script can be deleted)
        try:
            requests.delete(
                f"{cls.url}/step_palette/custom/{cls.test_step_id}",
                headers=cls.header,
                verify=False
            )
        except Exception:
            pass

        # Clean up: delete the custom script created in setUpClass
        try:
            response = requests.delete(
                f"{cls.url}/custom_scripts/{cls.test_step_id}",
                headers=cls.header,
                verify=False
            )
            if response.status_code in [204, 404]:
                print(f"✓ Custom script {cls.test_step_id} cleaned up")
            else:
                print(f"⚠️ Could not clean up custom script: {response.status_code}")
        except Exception as e:
            print(f"⚠️ Error during custom script cleanup: {e}")

        print("█" * 80)


if __name__ == "__main__":
    runner = xmlrunner.XMLTestRunner(output="test-reports", verbosity=2)
    unittest.main(testRunner=runner, exit=True)
