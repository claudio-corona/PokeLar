-- Cinquanta mosse ordinarie aggiuntive. Applicare dopo il codice.
-- Anteprima come predefinito. Impostare @applica_50=1 solo dopo la verifica.
SET NAMES utf8mb4;
SET @applica_50=0;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_50_mosse;
CREATE TEMPORARY TABLE tmp_pokelar_50_mosse (
    id BIGINT UNSIGNED PRIMARY KEY,
    slug VARCHAR(128) NOT NULL,
    expected_target VARCHAR(128) NOT NULL,
    next_mechanics LONGTEXT NULL,
    next_effects LONGTEXT NULL
) ENGINE=InnoDB;

INSERT INTO tmp_pokelar_50_mosse (id, slug, expected_target, next_mechanics, next_effects) VALUES
    (36, 'bulk-up', 'Chi la usa', NULL, '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":0,"rollScope":"per_action","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"defense","amount":1}]}]}'),
    (177, 'shift-gear', 'Chi la usa', NULL, '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":0,"rollScope":"per_action","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"dex","amount":2}]}]}'),
    (139, 'psyshield-bash', 'Un bersaglio', NULL, '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":3,"rollScope":"per_action","effects":[{"kind":"stat","stat":"defense","amount":1},{"kind":"stat","stat":"specialDefense","amount":1}]}]}'),
    (201, 'coaching', 'Alleati a portata', '{"version":1,"mechanics":[{"kind":"otherAllies"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"defense","amount":1}]}]}'),
    (131, 'take-heart', 'Chi la usa', '{"version":1,"mechanics":[{"kind":"clearAilments"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":0,"rollScope":"per_action","effects":[{"kind":"stat","stat":"spe","amount":1},{"kind":"stat","stat":"specialDefense","amount":1}]}]}'),
    (228, 'magnetic-flux', 'Chi la usa e gli alleati a portata', '{"version":1,"mechanics":[{"kind":"recipientTypes","types":["electric","steel"],"includeUser":true}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"defense","amount":1},{"kind":"stat","stat":"specialDefense","amount":1}]}]}'),
    (508, 'gear-up', 'Un alleato', '{"version":1,"mechanics":[{"kind":"recipientTypes","types":["electric","steel"]}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"spe","amount":1}]}]}'),
    (109, 'rototiller', 'Intero campo', '{"version":1,"mechanics":[{"kind":"recipientTypes","types":["grass"],"allActive":true}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"spe","amount":1}]}]}'),
    (353, 'flower-shield', 'Intero campo', '{"version":1,"mechanics":[{"kind":"recipientTypes","types":["grass"],"allActive":true}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"defense","amount":1}]}]}'),
    (101, 'fillet-away', 'Chi la usa', '{"version":1,"mechanics":[{"kind":"moveSelfDamage","amount":2}]}', '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":0,"rollScope":"per_action","effects":[{"kind":"stat","stat":"str","amount":2},{"kind":"stat","stat":"dex","amount":2},{"kind":"stat","stat":"spe","amount":2}]}]}'),
    (501, 'curse-non-ghost-user', 'Chi la usa', '{"version":1,"mechanics":[{"kind":"forbidUserType","type":"ghost"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":0,"rollScope":"per_action","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"defense","amount":1},{"kind":"stat","stat":"dex","amount":-1}]}]}'),
    (93, 'sharpen', 'Chi la usa', '{"version":1,"mechanics":[{"kind":"stackStat","limit":3}]}', '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":0,"rollScope":"per_action","effects":[{"kind":"stat","stat":"str","amount":1}]}]}'),
    (153, 'syrup-bomb', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"stackStat","limit":3}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"dex","amount":-1}]}]}'),
    (72, 'luster-purge', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"stackStat","limit":3}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":5,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"specialDefense","amount":-1}]}]}'),
    (373, 'mist-ball', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"stackStat","limit":3}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":5,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"spe","amount":-1}]}]}'),
    (421, 'dragon-cheer', 'Alleati a portata', '{"version":1,"mechanics":[{"kind":"otherAllies"},{"kind":"sceneMoveBoost","effect":"highCritical"},{"kind":"recipientTypes","types":["dragon"]}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"spe","amount":1}]}]}'),
    (255, 'victory-dance', 'Chi la usa', '{"version":1,"mechanics":[{"kind":"sceneMoveBoost","effect":"closePhysicalDice"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":0,"rollScope":"per_action","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"defense","amount":1}]}]}'),
    (359, 'focus-energy', 'Chi la usa', '{"version":1,"mechanics":[{"kind":"sceneMoveBoost","effect":"highCritical"}]}', NULL),
    (864, 'toxic-thread', 'Un bersaglio', NULL, '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"dex","amount":-1},{"kind":"condition","condition":"poison"}]}]}'),
    (113, 'dire-claw', 'Un bersaglio', NULL, '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":2,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"poison"}]},{"id":"g2","recipient":"resolved_target","chanceDice":2,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"paralysis"}]},{"id":"g3","recipient":"resolved_target","chanceDice":2,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"sleep"}]}]}'),
    (819, 'twister', 'Tutti i nemici a portata', NULL, '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":2,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"flinch"}]}]}'),
    (213, 'throat-chop', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneMoveBoost","effect":"soundLock"}]}', NULL),
    (794, 'wake-up-slap', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDice","amount":2,"when":{"targetConditionIn":["sleep"]}},{"kind":"cureTargetOnHit","condition":"sleep"}]}', NULL),
    (504, 'smelling-salts', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDice","amount":2,"when":{"targetConditionIn":["paralysis"]}},{"kind":"cureTargetOnHit","condition":"paralysis"}]}', NULL),
    (610, 'psystrike', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDefense","defense":"physical"}]}', NULL),
    (615, 'psyshock', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDefense","defense":"physical"}]}', NULL),
    (759, 'secret-sword', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDefense","defense":"physical"}]}', NULL),
    (676, 'return', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDiceScaled","source":"userHappiness","amountPerUnit":1,"maxMagnitude":5}]}', NULL),
    (857, 'stored-power', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDiceScaled","source":"userRaisedAttributes","amountPerUnit":1,"maxMagnitude":7}]}', NULL),
    (820, 'power-trip', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDiceScaled","source":"userRaisedAttributes","amountPerUnit":1,"maxMagnitude":7}]}', NULL),
    (633, 'punishment', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageDiceScaled","source":"targetRaisedAttributes","amountPerUnit":1,"maxMagnitude":7}]}', NULL),
    (334, 'false-swipe', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageHpFloor","minimum":1}]}', NULL),
    (432, 'hydro-steam', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sunWaterDamage"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":3,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"burn"}]}]}'),
    (479, 'constrict', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageMoveType","source":"typeless"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":1,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"dex","amount":-1}]}]}'),
    (539, 'multi-attack', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageMoveType","source":"primary"}]}', NULL),
    (541, 'revelation-dance', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageMoveType","source":"primary"}]}', NULL),
    (199, 'ivy-cudgel', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageMoveType","source":"secondary"}]}', NULL),
    (709, 'raging-bull', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"damageMoveType","source":"secondary"}]}', NULL),
    (451, 'soak', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneType","mode":"replace","type":"water"}]}', NULL),
    (494, 'magic-powder', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneType","mode":"replace","type":"psychic"}]}', NULL),
    (154, 'forest-s-curse', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneType","mode":"add","type":"grass"}]}', NULL),
    (424, 'trick-or-treat', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneType","mode":"add","type":"ghost"}]}', NULL),
    (210, 'anchor-shot', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneBlock","recipients":["resolved_target"]}]}', NULL),
    (247, 'spirit-shackle', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneBlock","recipients":["resolved_target"]}]}', NULL),
    (502, 'mean-look', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneBlock","recipients":["resolved_target"]}]}', NULL),
    (528, 'thousand-waves', 'Tutti i nemici a portata', '{"version":1,"mechanics":[{"kind":"sceneBlock","recipients":["resolved_target"]}]}', NULL),
    (799, 'snap-trap', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneBlock","recipients":["resolved_target"]}]}', NULL),
    (535, 'jaw-lock', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneBlock","recipients":["user","resolved_target"]}]}', NULL),
    (813, 'octolock', 'Un bersaglio', '{"version":1,"mechanics":[{"kind":"sceneBlock","recipients":["resolved_target"]}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"defense","amount":-1},{"kind":"stat","stat":"specialDefense","amount":-1}]}]}'),
    (763, 'no-retreat', 'Chi la usa', '{"version":1,"mechanics":[{"kind":"sceneBlock","recipients":["user"]}]}', '{"version":1,"groups":[{"id":"g1","recipient":"user","chanceDice":0,"rollScope":"per_action","effects":[{"kind":"stat","stat":"str","amount":1},{"kind":"stat","stat":"dex","amount":1},{"kind":"stat","stat":"spe","amount":1},{"kind":"stat","stat":"defense","amount":1},{"kind":"stat","stat":"specialDefense","amount":1}]}]}');

START TRANSACTION;
SELECT m.id FROM tmp_pokelar_50_mosse t JOIN moves m ON m.id=t.id ORDER BY m.id FOR UPDATE;

SELECT t.id, t.slug,
    CASE
        WHEN m.id IS NULL OR BINARY m.slug<>BINARY t.slug THEN 'identità mancante o diversa'
        WHEN NOT (BINARY m.target <=> BINARY t.expected_target) THEN 'bersaglio diverso'
        WHEN m.mechanics_json IS NOT NULL AND NOT (BINARY JSON_COMPACT(m.mechanics_json) <=> BINARY t.next_mechanics) THEN 'meccanica precedente diversa'
        WHEN m.effects_json IS NOT NULL AND NOT (BINARY JSON_COMPACT(m.effects_json) <=> BINARY t.next_effects) THEN 'effetti precedenti diversi'
        WHEN (m.mechanics_json IS NOT NULL OR t.next_mechanics IS NULL)
            AND (m.effects_json IS NOT NULL OR t.next_effects IS NULL) THEN 'già applicato'
        ELSE 'pronto'
    END AS esito
FROM tmp_pokelar_50_mosse t LEFT JOIN moves m ON m.id=t.id
ORDER BY t.id;

SELECT COUNT(*) INTO @conflitti_50
FROM tmp_pokelar_50_mosse t LEFT JOIN moves m ON m.id=t.id
WHERE m.id IS NULL OR BINARY m.slug<>BINARY t.slug OR NOT (BINARY m.target <=> BINARY t.expected_target)
    OR (m.mechanics_json IS NOT NULL AND NOT (BINARY JSON_COMPACT(m.mechanics_json) <=> BINARY t.next_mechanics))
    OR (m.effects_json IS NOT NULL AND NOT (BINARY JSON_COMPACT(m.effects_json) <=> BINARY t.next_effects));

UPDATE moves m JOIN tmp_pokelar_50_mosse t ON m.id=t.id AND BINARY m.slug=BINARY t.slug
SET m.mechanics_json=COALESCE(m.mechanics_json,t.next_mechanics),
    m.effects_json=COALESCE(m.effects_json,t.next_effects)
WHERE @applica_50=1 AND @conflitti_50=0
    AND ((m.mechanics_json IS NULL AND t.next_mechanics IS NOT NULL)
        OR (m.effects_json IS NULL AND t.next_effects IS NOT NULL));
SELECT @conflitti_50 AS conflitti, ROW_COUNT() AS mosse_aggiornate;
COMMIT;
DROP TEMPORARY TABLE tmp_pokelar_50_mosse;
