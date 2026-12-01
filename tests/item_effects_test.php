<?php
// Test script for item effects system
require_once __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/../public/api/item_effects.php';

// Test the ItemEffectHandler class
echo "Testing ItemEffectHandler...\n";

// Mock database connection (in real usage this would be PDO)
try {
    $cfg = pokelar_load_config();
    $pdo = pokelar_get_pdo($cfg);
    
    // Test getting available effect types
    $effectTypes = ItemEffectHandler::getAvailableEffectTypes();
    echo "Available effect types: " . implode(', ', $effectTypes) . "\n";
    
    // Test creating a basic effect definition
    $testEffect = [
        'type' => 'healing',
        'description' => 'Restores 10 HP',
        'parameters' => ['heal_amount' => 10],
        'target' => 'trainer'
    ];
    
    $definitionJson = ItemEffectHandler::createEffectDefinition($testEffect);
    echo "Created effect definition: $definitionJson\n";
    
    echo "ItemEffects system test completed successfully!\n";
    
} catch (Exception $e) {
    echo "Error in test: " . $e->getMessage() . "\n";
}