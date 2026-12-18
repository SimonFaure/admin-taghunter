-- D-039: offer the language choice on the GO / Spot phones of every EXISTING
-- scenario grant (project_go_spot_player_languages).
--
-- client_scenarios.player_languages NULL means "no picker" (decided 2026-10-07)
-- and stays so for grants made from now on. This switches the picker on, once,
-- for the grants that never had a setting: {"enabled": true, "languages": []}
-- = every language the licensee may be served (validated languages only, see
-- go.php resolvePlayerLanguages + ScenarioLanguages::visibleLanguages), the
-- scenario's default (French) preselected. A grant someone set by hand,
-- on or off, is left alone.
--
-- One-shot: the granted_at bound keeps a later re-run from switching on grants
-- made after this deploy.

UPDATE client_scenarios
SET player_languages = JSON_OBJECT('enabled', TRUE, 'languages', JSON_ARRAY())
WHERE mode IN ('go', 'spot')
  AND player_languages IS NULL
  AND granted_at < '2026-12-19 00:00:00';
