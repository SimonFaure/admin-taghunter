-- Tag Hunter GO / Spot "Players Instructions": free placement of the text and
-- the image on a slide.
--
-- `layout` is a JSON object, every value a PERCENTAGE of the slide:
--   {"text":  {"x":0,"y":0,"w":100,"h":100},   the text block's box
--    "image": {"x":0,"y":0,"w":100,"h":100},   the image's box
--    "focus": {"x":50,"y":50}}                 which part of the image stays
--                                              visible when it is cropped
-- NULL = both boxes cover the whole slide, which is exactly how slides were
-- drawn before this column existed. So there is nothing to back-fill.
--
-- Safe to run multiple times: guarded on INFORMATION_SCHEMA, like every other
-- migration here. Run BEFORE deploying go.php (tutorial_list / tutorial_update
-- use the column; `load` tolerates its absence).
--
-- Design: memory project_go_spot_players_instructions_carousel.

SET @s := IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'go_tutorial_slides'
       AND COLUMN_NAME = 'layout') = 0,
    'ALTER TABLE go_tutorial_slides ADD COLUMN layout TEXT NULL DEFAULT NULL AFTER background_fit',
    'DO 0');
PREPARE s FROM @s; EXECUTE s; DEALLOCATE PREPARE s;
