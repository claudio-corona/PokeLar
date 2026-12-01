<?php
// Unit test for the ItemEffectHandler class
require_once __DIR__ . '/../public/api/item_effects.php';

class ItemEffectHandlerTest 
{
    public function runTests()
    {
        echo "Running ItemEffectHandler tests...\n";
        
        // Test 1: Test effect type retrieval
        $types = ItemEffectHandler::getAvailableEffectTypes();
        if (count($types) > 0) {
            echo "✓ Effect types retrieved successfully\n";
        } else {
            echo "✗ Failed to retrieve effect types\n";
        }
        
        // Test 2: Test creating effect definition
        $testEffect = [
            'type' => 'healing',
            'description' => 'Test healing effect',
            'parameters' => ['heal_amount' => 5],
            'target' => 'trainer'
        ];
        
        $definition = ItemEffectHandler::createEffectDefinition($testEffect);
        if ($definition && strpos($definition, 'healing') !== false) {
            echo "✓ Effect definition created successfully\n";
        } else {
            echo "✗ Failed to create effect definition\n";
        }
        
        echo "ItemEffectHandler tests completed.\n";
    }
}

// Run the test
if (php_sapi_name() === 'cli') {
    $test = new ItemEffectHandlerTest();
    $test->runTests();
}