import { buildDnaReport } from './chess-dna.js';
import { buildReportBaseMinuteTable } from './time-control.js';
export function extractClockTags(pgn){return Array.from(String(pgn||'').matchAll(/\[%clk\s+([^\]]+)\]/g),m=>String(m[1]||'').trim());}
export function dnaClockSeconds(value){
 const text=String(value||'').trim();if(!text)return null;
 const parts=text.split(':');if(parts.length<2||parts.length>3||parts.some(part=>!/^\d+(?:\.\d+)?$/.test(part)))return null;
 const numbers=parts.map(Number);if(numbers.some(number=>!Number.isFinite(number)||number<0)||numbers.slice(1).some(number=>number>=60))return null;
 return parts.length===3?numbers[0]*3600+numbers[1]*60+numbers[2]:numbers[0]*60+numbers[1];
}

export function buildSavedDnaReport(analyzed, selection, cached, source) {
  const reportGames = analyzed;
  const report:any=buildDnaReport(reportGames);
  report.baseMinuteBuckets=buildReportBaseMinuteTable(report,reportGames);
  report.selection=selection.counts;
  const reusedReport = reportGames.filter(g => cached.get(g.fingerprint)?.analysis?.moves).length;
  report.execution={selected:reportGames.length,reused:reusedReport,analyzed:reportGames.length-reusedReport,failed:0,saved:reportGames.length};
  report.source = source;
  return report;
}


import { DNA_ENGINE_VERSION, DNA_ANALYSIS_SCHEMA_VERSION } from './chess-dna.js';

export function cachedReview(row, fingerprint, history) {
  const moves = row?.game_json?.analysis?.moves;
  if (row?.fingerprint !== fingerprint || row?.engine_version !== DNA_ENGINE_VERSION ||
      row?.analysis_schema_version !== DNA_ANALYSIS_SCHEMA_VERSION ||
      !Array.isArray(moves) || !history.length || moves.length !== history.length) return null;
  const chance = n => Number.isFinite(n) && n >= 0 && n <= 100;
  return moves.every((m,i) => m?.index === i &&
    m.playedUci === history[i].from + history[i].to + (history[i].promotion || '') &&
    typeof m.classification === 'string' && m.classification &&
    chance(m.whiteChanceBefore) && chance(m.whiteChanceAfter) &&
    Number.isFinite(m.bestScore) && Number.isFinite(m.afterScore)) ? moves : null;
}
