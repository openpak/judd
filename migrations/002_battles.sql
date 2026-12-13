-- Keep original uploads for audit. A rematch reuses the lobby but has a new start.
-- Old records without both identifiers only collapse identical payload retries.
CREATE VIEW judd_battles AS
WITH keyed AS (
 SELECT *, CASE WHEN (result_data->>'SessionID') ~ '^[1-9][0-9]*$'
                 AND (result_data->>'StartNetworkTime') ~ '^[1-9][0-9]*$'
   THEN 'game:' || (result_data->>'SessionID') || ':' || (result_data->>'StartNetworkTime')
   ELSE coalesce('digest:' || nullif(boss_digest,''), 'row:' || id::text) END AS battle
 FROM judd_results WHERE type = 'splatfest' AND fes_team IN (0,1) AND pid > 0
)
SELECT DISTINCT ON (fes_id, battle, pid) * FROM keyed ORDER BY fes_id, battle, pid, id;
CREATE INDEX judd_player_results ON judd_results (pid, created_at DESC);
