-- Aggregate reference for the isolated, tracked Chess.com cohort. Bind the
-- disposable owner as $1 in a read-only transaction. Never emit source rows.
with sources as materialized (
  select identity_key, game_json as g,
         (game_json->>'playedAt')::timestamptz at time zone 'UTC' as finished,
         (game_json->>'date')::date +
         substring(game_json->>'pgn' from '(?n)^\[UTCTime "([0-9:]+)"\]')::time as started
  from public.user_chess_memory_games
  where user_id = $1::uuid and provider = 'chesscom'
    and game_json->>'legalPgn' = 'true' and game_json->>'plyFactsStatus' = 'ready'
    and lower(game_json->>'variant') = 'standard'
    and substring(game_json->>'pgn' from '(?n)^\[Timezone "([A-Za-z]+)"\]') in ('UTC','GMT')
), flags as (
  select * from public.get_user_chess_memory_alias_flags(
    $1::uuid, array(select identity_key from sources), true
  )
), eligible as (
  select s.identity_key, s.started, s.finished, left(s.g->>'playerColor', 1) as owner_side
  from sources s join flags f using (identity_key)
  join public.user_chess_memory_plies p on p.user_id = $1::uuid and p.identity_key = s.identity_key
  where f.provider_eligible and not f.bot_practice and s.started <= s.finished
  group by s.identity_key, s.started, s.finished, s.g->>'playerColor', s.g->>'plyCount'
  having count(*) = (s.g->>'plyCount')::integer
     and bool_or(p.mover_color = left(s.g->>'playerColor', 1))
), ordered as (
  select *, row_number() over w as n, count(*) over () as total,
         max(finished) over (w rows between unbounded preceding and 1 preceding) as previous_end
  from eligible window w as (order by started, finished, identity_key)
), gaps as (
  select n - 1 as cut, total from ordered where started > previous_end
), first_cut as (
  select cut from gaps where cut < (select max(cut) from gaps)
  order by abs(100 * cut - 70 * total), cut limit 1
), second_cut as (
  select cut from gaps where cut > (select cut from first_cut)
  order by abs(100 * cut - 85 * total), cut limit 1
), observations as (
  select o.identity_key,
         case when o.n <= a.cut then 1 when o.n <= b.cut then 2 else 3 end as part,
         split_part(p.fen_before, ' ', 1) || ' ' || p.mover_color || ' ' ||
         split_part(p.fen_before, ' ', 3) as position_key
  from ordered o join public.user_chess_memory_plies p
    on p.identity_key = o.identity_key and p.user_id = $1::uuid and p.mover_color = o.owner_side
  cross join first_cut a cross join second_cut b
), exposure as (
  select *, min(part) over (partition by position_key) as earliest from observations
)
select part, count(distinct identity_key)::integer as games, count(*)::integer as decisions,
       count(*) filter (where earliest < part)::integer as familiar,
       count(distinct position_key) filter (where earliest = part)::integer as unique_new,
       (select count(*)::integer + 1 from gaps) as time_groups
from exposure group by part order by part;
