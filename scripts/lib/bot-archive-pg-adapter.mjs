// Local test adapter over supabase/proposals/bot-version-archive.sql. query(sql, params) -> rows.
export function pgBotArchiveRepository(query) {
  const one = async (sql, params) => (await query(sql, params))[0] ?? null;
  const record = (r) => ({ versionId: r.version_id, createdAt: r.created_at, checksum: r.checksum, json: r.artifact_json });
  return {
    async insertArtifact(user, r) {
      return (await one('select public.bot_archive_insert($1,$2,$3,$4,$5) as v', [user, r.versionId, r.createdAt, r.checksum, r.json])).v;
    },
    async getArtifact(user, id) {
      const r = await one('select * from public.bot_versions where user_id=$1 and version_id=$2', [user, id]);
      return r && record(r);
    },
    async listArtifacts(user) {
      return (await query('select * from public.bot_versions where user_id=$1 order by created_at collate "C", version_id collate "C"', [user])).map(record);
    },
    async getState(user) {
      // One statement, so the revision and statuses come from the same snapshot.
      const r = await one(`select s.revision, s.first_version_id, s.active_version_id,
        (select jsonb_object_agg(v.version_id, v.status) from public.bot_versions v where v.user_id = s.user_id) as statuses
        from public.bot_archive_state s where s.user_id=$1`, [user]);
      return {
        revision: r?.revision ?? 0, firstVersionId: r?.first_version_id ?? null, activeVersionId: r?.active_version_id ?? null,
        statuses: Object.assign(Object.create(null), r?.statuses ?? {}),
      };
    },
    async applyTransition(user, revision, t) {
      return (await one('select public.bot_archive_transition($1,$2,$3,$4,$5) as v', [user, revision, t.type, t.versionId, t.at])).v;
    },
    async listEvents(user) {
      return (await query('select * from public.bot_archive_events where user_id=$1 order by seq', [user]))
        .map((e) => ({ seq: e.seq, type: e.type, versionId: e.version_id, fromVersionId: e.from_version_id, at: e.at }));
    },
    async getPin(user, game) {
      const r = await one('select * from public.bot_game_pins where user_id=$1 and game_id=$2', [user, game]);
      return r && { gameId: r.game_id, versionId: r.version_id, checksum: r.checksum, seed: r.seed === null ? null : Number(r.seed), pinnedAt: r.pinned_at };
    },
    async insertPin(user, revision, p) {
      return (await one('select public.bot_archive_pin($1,$2,$3,$4,$5,$6,$7) as v',
        [user, revision, p.gameId, p.versionId, p.checksum, p.seed, p.pinnedAt])).v;
    },
  };
}
