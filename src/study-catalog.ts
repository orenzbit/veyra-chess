import { practiceLines } from './opening-practice-data.js';
import { dragonPractice } from './study-dragon-practice.js';
import { OPENING_TRAPS } from './opening-traps.js';
import { branches } from './opening-path.js';
import { sansOf, type LearnLine, type LearnOpening } from './opening-divergence.js';

/** Add stable, provenance-tagged study routes while preserving every source line verbatim. */
export function studyCatalog(data: any[]): any[] {
  if (!Array.isArray(data)) return [];
  // Use the owning course even for short traps and ambiguous transpositions.
  const trapOwners:Record<string,string>={
    'fools-mate':'barnes-opening','scholars-mate':'scholar-s-mate-defense',
    'queen-sac-knight-mate':'philidor-defense','shilling-gambit':'italian',
    'elephant-trap':'queen-s-gambit-declined','englund-gambit-trap':'englund-gambit',
    'albin-knight-promotion':'albin-counter-gambit','noahs-ark':'ruylopez',
    'morra-queen-trap':'sicilian','fishing-pole':'ruylopez','berlin-queen-fork':'ruylopez',
    'budapest-smothered':'budapest','sicilian-f7-queen':'sicilian',
  };
  const practiceByPrefix = { ...(practiceLines as Record<string, string>), ...dragonPractice };
  const existing=new Set(data.flatMap(op=>op.lines.map(line=>sansOf(line).join(' '))));
  return data.map((op) => {
    if (!op || !Array.isArray(op.lines)) return op;
    const additions = new Map<string, any>();
    const sourceLines = op.lines as LearnLine[];
    const add = (name: string, san: string[], source: 'practice'|'authored'|'trap', parent: LearnLine, start: number, studyColor?: 'w'|'b',studyNameHe?:string) => {
      if (!san.length) return;
      const key = san.join(' ');
      if (existing.has(key)) return;
      const prior = additions.get(key);
      if (prior && prior.studySource !== 'practice') return;
      const id = `study-${encodeURIComponent(key).replace(/%/g, "_")}`;
      additions.set(key, { id, name, studyNameHe, moves: san.map((m) => [m]), studySource: source, studyBase: parent.id, studyStart: start, ...(studyColor ? { studyColor } : {}) });
    };

    // Generated exercises extend complete repertoire lines by exact SAN prefix.

    for (const base of sourceLines) {
      const prefix = sansOf(base);
      const continuation = practiceByPrefix[prefix.join(' ')];
      if (continuation) {
        const tail = continuation.split(/\s+/).filter(Boolean);
        add(`${base.name || base.id} · exercise`, [...prefix, ...tail], 'practice', base, prefix.length);
      }
    }

    // The authored Najdorf set and its mapped extensions are maintained in opening-path.ts.
    if (op.id === 'sicilian') {
      const root=sourceLines.find(l=>sansOf(l).join(' ')==='e4 c5');
      if(root) for (const route of branches(op as LearnOpening, root, {})) {
        if(route.source!=='veyra')continue;
        const parent=parentFor(route.san,sourceLines);
        add(route.name, route.san, 'authored', parent, commonPrefix(route.san, sansOf(parent)));
      }
    }

    for (const trap of OPENING_TRAPS) {
      if(trapOwners[trap.id]!==op.id)continue;
      const parent=parentFor(trap.moves,sourceLines);
      add(trap.name.en,trap.moves,'trap',parent,commonPrefix(trap.moves,sansOf(parent)),
        trap.victim==='w'?'b':'w',trap.name.he);
    }
    for(const key of additions.keys())existing.add(key);
    return { ...op, lines: [...sourceLines, ...additions.values()] };
  });
}

function commonPrefix(a: string[], b: string[]): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}
function parentFor(san: string[], lines: LearnLine[]): LearnLine {
  return lines.reduce((best, line) => commonPrefix(san, sansOf(line)) > commonPrefix(san, sansOf(best)) ? line : best, lines[0]);
}
