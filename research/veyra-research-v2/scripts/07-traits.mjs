// Re-expresses the v1 Tal aggregates in the V2 evidence schema. No new measurement on the unlicensed PGN is run here.
import { readFileSync, writeFileSync } from 'node:fs';
const OUT = new URL('../', import.meta.url).pathname, V1 = OUT + '../legend-style-v1/';
const claims = Object.values(JSON.parse(readFileSync(V1 + 'evidence/claims.json', 'utf8'))).filter((c) => c.player === 'tal');
const fals = Object.values(JSON.parse(readFileSync(V1 + 'evidence/falsification.json', 'utf8'))).filter((c) => c.player === 'tal');
const pct = (x) => Math.round(x * 10000) / 100;
const STATUS = {
  offer: ['PARTIALLY_SUPPORTED', 'עבר הפרכה רק לשנות ה־50 וה־60; המדד כולל גם כלים תלויים וטעויות.'],
  into_half: ['HYPOTHESIS', 'עבר את הסף הראשוני ב־v1 ונחלש בבדיקת ההפרכה.'],
  queen_trade: ['HYPOTHESIS', 'נכשל בבקרת תקופה (era_pool).'], piece_trade: ['HYPOTHESIS', 'נכשל בבקרת תקופה (era_pool).'],
  castle: ['HYPOTHESIS', 'נכשל בבקרת תקופה ובחתך שחור.'] };
const NAME = { capture: 'הכאה כשאפשר', check: 'שח כשאפשר', queen_trade: 'החלפת מלכות', piece_trade: 'החלפה שווה של קל/צריח', offer: 'הצעת חומר (2+ נקודות)',
  sacrifice_kept: 'הקרבה שנשארת אחרי 4 חצאי־מסעים', pawn_break: 'פריצת רגלים', castle: 'הצרחה מוקדמת', storm: 'סערת רגלים בהצרחות הפוכות', develop: 'פיתוח עד מסע 15',
  into_half: 'כניסת כלי לחצי היריב', retreat: 'נסיגת כלי', king_center: 'מלך למרכז בסיום', rook_open: 'צריח לטור פתוח' };
const features = claims.map((c) => {
  const f = fals.find((x) => x.feature === c.feature);
  const [status, note] = STATUS[c.feature] || ['REJECTED', 'לא מבדיל את טל מיריביו באותם משחקים (נדחה כמאפיין ייחודי, לא כטענה שטל לא עשה זאת).'];
  return { feature_id: 'tal.' + c.feature, name: NAME[c.feature], definition: c.label, hypothesis: `טל בוחר "${NAME[c.feature]}" בשיעור שונה מיריביו באותם משחקים`,
    measurement_method: 'שיעור בחירה מתוך הזדמנויות חוקיות; טל מול יריביו באותם משחקים; רק חלוקת train של v1', sample_size: { games: c.games, opportunities: c.opportunities, selections: c.selections },
    player_frequency_pct: pct(c.rate), comparison_frequency_pct: pct(c.comparison.rate), effect_size: { difference_pp: pct(c.diff), ratio: Math.round((c.rate / c.comparison.rate) * 100) / 100, z: c.z },
    confidence: status === 'PARTIALLY_SUPPORTED' ? 'medium-low' : status === 'HYPOTHESIS' ? 'low' : 'n/a', validation_status: status, status_reason: note, failed_checks: c.failed,
    confounders: { colour: c.subsets && { white_z: c.subsets.white?.z, black_z: c.subsets.black?.z }, result_and_period_cuts: f ? f.cuts : 'לא נבדק בסבב ההפרכה', phase: c.phase, prior_material: c.material_balance, opponent_strength: f?.cuts.vs_elite || 'INSUFFICIENT_DATA',
      prior_positional_advantage: 'NOT_MEASURED', opening_type: 'NOT_MEASURED', pawn_structure: 'NOT_MEASURED', competition_type: 'NOT_MEASURED' },
    counterexamples: [], supporting_games: [], contradicting_games: [], applicable_positions: c.label, historical_period: c.feature === 'offer' ? '1950–1969 (בעשורים מאוחרים ההפרש לא מובהק)' : 'כל המאגר',
    limitations: ['source_license של המאגר (Tal.pgn) לא מאומת', 'בדיקות החתכים נבחרו אחרי שראו את התוצאות', 'אין שעוני חשיבה'],
    recommended_bot_behavior: status === 'PARTIALLY_SUPPORTED' ? 'העדפה קטנה להצעת חומר, רק בין מסעים ש־Chessy לא מדרג כירודים בבירור; לא לכפות הקרבות.' : 'משקל אפס בהתנהגות הבוט.', source_license: 'UNVERIFIED' };
});
const UNMEASURED = ['פילוסופיה משחקית', 'בחירת מסעי מועמדים', 'הערכת עמדה', 'החלטות בחוסר ודאות', 'משחק בעמדות שוות או נחותות', 'יתרון פיתוח כמניע להקרבה', 'הקרבת רגלי מול הקרבת איכות מול הקרבת כלי', 'בחירת וריאציות פתיחה', 'יוזמה', 'איומים מרובים', 'התקפה על המלך', 'המשך אחרי הגנה מוצלחת', 'משחק פוזיציוני', 'טכניקת סיומים', 'התאמה ליריב', 'שינוי לאורך הקריירה (מעבר למדד הצעת חומר)', 'מה מבדיל ניצחונות, תיקו והפסדים'];
const unmeasured = UNMEASURED.map((t, i) => ({ feature_id: 'tal.topic.' + String(i + 1).padStart(2, '0'), name: t, validation_status: 'INSUFFICIENT_DATA', recommended_bot_behavior: 'משקל אפס עד שתהיה מדידה.' }));
const w = (n, d) => writeFileSync(OUT + 'players/tal/' + n, JSON.stringify(d, null, 1));
w('style-features.json', { player_id: 'tal', features: [...features, ...unmeasured] });
w('verified-traits.json', { player_id: 'tal', traits: [], note: 'אף מאפיין לא עומד ברף VERIFIED: אין שכפול על מאגר עצמאי ברישיון מאומת, ואין בדיקת holdout.' });
w('rejected-traits.json', { player_id: 'tal', traits: features.filter((f) => f.validation_status === 'REJECTED').map(({ feature_id, name, status_reason, effect_size }) => ({ feature_id, name, status_reason, effect_size })) });
const by = (s) => [...features, ...unmeasured].filter((f) => f.validation_status === s).map((f) => f.feature_id);
w('profile.json', { player_id: 'tal', name: 'Mikhail Tal', profile_version: '2.0-draft', source_license: 'UNVERIFIED (aggregates), CC0 (positions)', verified: [], partially_supported: by('PARTIALLY_SUPPORTED'), hypotheses: by('HYPOTHESIS'), rejected: by('REJECTED'), insufficient_data: by('INSUFFICIENT_DATA'), product_use: 'BLOCKED for measured traits until the owner decides on licensing' });
w('evidence.json', { player_id: 'tal', sources: [{ id: 'veyra-tal-pgn', license: 'UNVERIFIED', used_for: 'v1 aggregate measurements only' }, { id: 'chesspgn-tal-cc0', license: 'CC0-1.0', used_for: 'positions, model games, engine checks' }],
  measurements: features.map((f) => ({ feature_id: f.feature_id, sample_size: f.sample_size, player_frequency_pct: f.player_frequency_pct, comparison_frequency_pct: f.comparison_frequency_pct, z: f.effect_size.z, from: 'research/legend-style-v1/evidence/claims.json' })) });
const n = (s) => by(s).length;
console.log({ features: features.length, partial: n('PARTIALLY_SUPPORTED'), hyp: n('HYPOTHESIS'), rejected: n('REJECTED'), insufficient: n('INSUFFICIENT_DATA') });
