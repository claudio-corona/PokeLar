-- V6B. Richiede il motore V6, mechanics_json ed effects_json.
-- Anteprima come predefinito. Dopo aver verificato gli esiti, impostare @applica_v6=1.
SET @applica_v6=0;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_v6;
CREATE TEMPORARY TABLE tmp_pokelar_v6 (
    id BIGINT UNSIGNED PRIMARY KEY,
    slug VARCHAR(128) NOT NULL,
    next_mechanics LONGTEXT NOT NULL,
    next_effects LONGTEXT NULL
) ENGINE=InnoDB;

INSERT INTO tmp_pokelar_v6 (id, slug, next_mechanics, next_effects) VALUES
    (485, 'moonlight', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"moonlight"}]}', NULL),
    (258, 'wish', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"wish"}]}', NULL),
    (120, 'strength-sap', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"strength-sap"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"stat","stat":"str","amount":-1}]}]}'),
    (499, 'pain-split', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"pain-split"}]}', NULL),
    (76, 'stockpile', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"stockpile"}]}', NULL),
    (735, 'spit-up', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"spit-up"}]}', NULL),
    (455, 'swallow', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"swallow"}]}', NULL),
    (83, 'aqua-ring', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"aqua-ring"}]}', NULL),
    (639, 'ingrain', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"ingrain"}]}', NULL),
    (413, 'jungle-healing', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"jungle-healing"}]}', NULL),
    (458, 'lunar-blessing', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"lunar-blessing"}]}', NULL),
    (635, 'purify', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"purify"}]}', NULL),
    (107, 'heal-block', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"heal-block"}]}', NULL),
    (614, 'psychic-noise', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"psychic-noise"}]}', NULL),
    (166, 'sky-drop', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"sky-drop"},{"kind":"charge","chargeActions":1,"releaseActions":1,"outOfRange":{"mode":"air","allowedMoves":["thunder","twister","sky-uppercut","gust","hurricane","smack-down"],"vulnerable":{"extraDamage":2,"noReactions":true,"ignoreForceFields":true,"ignoreCover":true}}}]}', NULL),
    (316, 'electro-shot', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"electro-shot"},{"kind":"charge","chargeActions":1,"releaseActions":1,"weatherOverrides":{"rain":0},"onChargeStart":{"kind":"statGroup","recipient":"user","effects":[{"kind":"stat","stat":"spe","amount":1}]}}]}', NULL),
    (496, 'magma-storm', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"magma-storm"}]}', NULL),
    (566, 'shadow-force', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"shadow-force"},{"kind":"charge","chargeActions":1,"releaseActions":1,"outOfRange":{"mode":"vanished","allowedMoves":[]},"ignoreProtection":true}]}', NULL),
    (365, 'lucky-chant', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"lucky-chant"}]}', NULL),
    (371, 'secret-power', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"secret-power"}]}', NULL),
    (542, 'nature-s-power', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"nature-s-power"}]}', NULL),
    (495, 'magic-coat', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"magic-coat"}]}', NULL),
    (721, 'snatch', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"snatch"}]}', NULL),
    (150, 'bouncy-bubble', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"bouncy-bubble"},{"kind":"drain","recipient":"user","numerator":1,"denominator":2,"rounding":"floor","source":"directDamageApplied","willCost":0}]}', NULL),
    (776, 'zippy-zap', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"zippy-zap"},{"kind":"forcedCritical"}]}', NULL),
    (151, 'sappy-seed', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"sappy-seed"}]}', NULL),
    (127, 'glitzy-glow', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"glitzy-glow"},{"kind":"fieldEffect","effect":"forceField","scope":"userSide","durationRounds":4,"categories":["special"],"reduction":1}]}', NULL),
    (889, 'baddy-bad', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"baddy-bad"},{"kind":"fieldEffect","effect":"forceField","scope":"userSide","durationRounds":4,"categories":["physical"],"reduction":1}]}', NULL),
    (319, 'buzzy-buzz', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"buzzy-buzz"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"paralysis"}]}]}'),
    (590, 'pika-papow', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"pika-papow"},{"kind":"damageDiceScaled","source":"userHappiness","amountPerUnit":1,"maxMagnitude":5}]}', NULL),
    (307, 'veevee-volley', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"veevee-volley"},{"kind":"damageDiceScaled","source":"userHappiness","amountPerUnit":1,"maxMagnitude":5}]}', NULL),
    (346, 'sizzly-slide', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"sizzly-slide"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":0,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"burn"}]}]}'),
    (593, 'floaty-fall', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"floaty-fall"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":3,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"flinch"}]}]}'),
    (724, 'freezy-frost', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"freezy-frost"},{"kind":"resetBattleModifiers","scope":"resolved_target","stats":"attributesAndTraits"}]}', NULL),
    (703, 'sparkly-swirl', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"sparkly-swirl"}]}', NULL),
    (793, 'splishy-splash', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"splishy-splash"}]}', '{"version":1,"groups":[{"id":"g1","recipient":"resolved_target","chanceDice":3,"rollScope":"per_recipient","effects":[{"kind":"condition","condition":"paralysis"}]}]}'),
    (253, 'healing-wish', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"healing-wish"}]}', NULL),
    (489, 'lunar-dance', '{"version":1,"mechanics":[{"kind":"phaseSix","move":"lunar-dance"}]}', NULL);

START TRANSACTION;
-- I valori attesi precedenti per i campi toccati sono NULL.
-- Sono accettati anche i valori V6 già importati per consentire il rilancio.
SELECT m.id FROM tmp_pokelar_v6 t JOIN moves m ON m.id=t.id ORDER BY m.id FOR UPDATE;
SELECT t.id, t.slug,
    CASE
        WHEN m.id IS NULL OR BINARY m.slug<>BINARY t.slug THEN 'identità mancante o diversa'
        WHEN m.mechanics_json IS NOT NULL AND BINARY JSON_COMPACT(m.mechanics_json)<>BINARY t.next_mechanics THEN 'meccanica precedente diversa'
        WHEN t.next_effects IS NOT NULL AND m.effects_json IS NOT NULL AND BINARY JSON_COMPACT(m.effects_json)<>BINARY t.next_effects THEN 'effetti precedenti diversi'
        WHEN m.mechanics_json IS NOT NULL AND (t.next_effects IS NULL OR m.effects_json IS NOT NULL) THEN 'già applicato'
        ELSE 'pronto'
    END AS esito
FROM tmp_pokelar_v6 t LEFT JOIN moves m ON m.id=t.id
ORDER BY t.id;

SELECT COUNT(*) INTO @conflitti_v6
FROM tmp_pokelar_v6 t LEFT JOIN moves m ON m.id=t.id
WHERE m.id IS NULL OR BINARY m.slug<>BINARY t.slug
    OR (m.mechanics_json IS NOT NULL AND BINARY JSON_COMPACT(m.mechanics_json)<>BINARY t.next_mechanics)
    OR (t.next_effects IS NOT NULL AND m.effects_json IS NOT NULL AND BINARY JSON_COMPACT(m.effects_json)<>BINARY t.next_effects);

UPDATE moves m JOIN tmp_pokelar_v6 t ON m.id=t.id AND BINARY m.slug=BINARY t.slug
SET m.mechanics_json=COALESCE(m.mechanics_json,t.next_mechanics),
    m.effects_json=COALESCE(m.effects_json,t.next_effects)
WHERE @applica_v6=1 AND @conflitti_v6=0
    AND (m.mechanics_json IS NULL OR (t.next_effects IS NOT NULL AND m.effects_json IS NULL));
SELECT @conflitti_v6 AS conflitti_v6, ROW_COUNT() AS mosse_aggiornate;
COMMIT;
DROP TEMPORARY TABLE tmp_pokelar_v6;
