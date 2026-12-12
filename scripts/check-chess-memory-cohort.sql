-- Read-only inventory of a single disposable, owner-seeded Chess.com export
-- import. Bind $1 as the fixture owner's UUID in a READ ONLY transaction.
-- Only aggregates leave the database. This is an audit, not a training query.
with sources as materialized (
  select identity_key, game_json as j,
         (game_json->>'playedAt')::timestamptz at time zone 'UTC' as finish,
         replace(game_json->>'date', '-', '.') as start_day,
         substring(game_json->>'pgn' from '(?n)^\[UTCDate "([0-9.]+)"\]') as source_day,
         substring(game_json->>'pgn' from '(?n)^\[EndDate "([0-9.]+)"\]') as end_day,
         substring(game_json->>'pgn' from '(?n)^\[EndTime "([0-9:]+)"\]') as end_clock,
         substring(game_json->>'pgn' from '(?n)^\[Timezone "([A-Za-z]+)"\]') as source_zone,
         case when (game_json->>'timeControl') ~ '^[0-9]{1,7}([+][0-9]{1,6})?$'
              then split_part(game_json->>'timeControl', '+', 1)::bigint
                 + 40 * coalesce(nullif(split_part(game_json->>'timeControl', '+', 2), ''), '0')::bigint
         end as nominal_seconds
    from public.user_chess_memory_games
   where user_id = $1::uuid and provider = 'chesscom'
), flags as (
  select * from public.get_user_chess_memory_alias_flags(
    $1::uuid, array(select identity_key from sources), true
  )
), counts as (
  select s.identity_key, count(p.ply_index) as plies,
         count(p.ply_index) filter (where p.mover_color =
           case s.j->>'playerColor' when 'white' then 'w' when 'black' then 'b' end) as owner_plies
    from sources s left join public.user_chess_memory_plies p
      on p.user_id = $1::uuid and p.identity_key = s.identity_key
   group by s.identity_key
), checked as (
  select s.*, c.plies, c.owner_plies, f.bot_practice,
         (f.provider_eligible and f.bot_practice is not true
          and s.j->>'legalPgn' = 'true' and lower(s.j->>'variant') = 'standard'
          and s.j->>'plyFactsStatus' = 'ready' and c.plies = (s.j->>'plyCount')::int
          and c.owner_plies > 0) as eligible,
         case when nominal_seconds is null then 'other'
              when nominal_seconds < 180 then 'under_180'
              when nominal_seconds < 600 then '180_to_599'
              when nominal_seconds < 3600 then '600_to_3599'
              else '3600_or_more' end as band
    from sources s join counts c using (identity_key) left join flags f using (identity_key)
)
select coalesce(band, 'all') as nominal_band,
       count(*)::int as games,
       count(*) filter (where eligible)::int as eligible_games,
       count(*) filter (where bot_practice)::int as practice_games,
       count(*) filter (where eligible and j->>'timeClass' is not null)::int as official_class_known,
       count(*) filter (where start_day is null or source_day is distinct from start_day)::int as start_mismatch,
       count(*) filter (where finish is null or source_zone is null or source_zone not in ('UTC','GMT')
              or to_char(finish, 'YYYY.MM.DD HH24:MI:SS') is distinct from end_day || ' ' || end_clock)::int as finish_mismatch,
       count(*) filter (where eligible and source_day <> end_day)::int as crosses_midnight,
       count(distinct source_day) filter (where eligible)::int as start_days,
       sum(plies)::int as plies, sum(owner_plies) filter (where eligible)::int as eligible_owner_plies
  from checked group by grouping sets ((), (band)) order by nominal_band;
