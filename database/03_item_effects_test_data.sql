-- Test data for item effects
-- This shows examples of how items with structured effects would be defined

-- Example healing item with structured effect definition
UPDATE items SET 
    effect_type = 'healing',
    effect_definitions_json = '{"type": "healing", "description": "Restores 10 HP to the user", "parameters": {"heal_amount": 10}, "target": "trainer"}'
WHERE slug = 'pozione';

-- Example status removal item
UPDATE items SET 
    effect_type = 'status_condition',
    effect_definitions_json = '{"type": "status_condition", "description": "Removes negative status conditions", "conditions": ["poisoned", "burned", "paralyzed"], "target": "trainer"}'
WHERE slug = 'antidoto';

-- Example stat boost item
UPDATE items SET 
    effect_type = 'stat_modification',
    effect_definitions_json = '{"type": "stat_modification", "description": "Boosts attack by 2 for 3 turns", "stat_changes": {"attack": 2}, "duration": 3, "target": "trainer"}'
WHERE slug = 'potenziatore';