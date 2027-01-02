// SPDX-License-Identifier: MIT
// Compile only Veyra's existing MIT repertoire and the CC0 ECO catalog. No player data.
// The browser can follow known edges without replaying the same opening 100 times.
import {readFile, writeFile} from 'node:fs/promises';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';

const read = async name => JSON.parse(await readFile('public/data/' + name + '.json', 'utf8'));
const position = chess => chess.fen().split(' ').slice(0, 4).join(' ');

export async function buildOpeningPositions() {
  const [eco, repertoire] = await Promise.all([read('study-eco'), read('openings')]);
  const chess = new Chess();
  const keys = new Map();
  const positions = [];
  const edges = [];
  const lines = [];
  // Walk the common prefixes once. The rules layer's FEN already drops an unusable
  // en passant square. Preserve side, castling rights and legal en passant captures.
  const tree = new Map();
  for (const row of [...eco, ...repertoire]) {
    const moves = row.moves || row.m.split(' ');
    let node = tree;
    for (const san of moves) {
      if (!node.has(san)) node.set(san, new Map());
      node = node.get(san);
    }
    lines.push({san: moves.join(' '), name: row.name, eco: row.eco, family: row.id?.split('/')[0]});
  }
  function visit(node) {
    const key = position(chess);
    if (!keys.has(key)) {
      keys.set(key, positions.length);
      positions.push(key);
      edges.push({});
    }
    const id = keys.get(key);
    for (const [san, children] of node) {
      const move = chess.move(san);
      if (move.san !== san) throw Error('Noncanonical opening move ' + san);
      const next = visit(children);
      if (edges[id][san] !== undefined && edges[id][san] !== next) throw Error('Inconsistent opening edge');
      edges[id][san] = next;
      chess.undo();
    }
    return id;
  }
  visit(tree);
  await writeFile('dist/data/opening-positions.json', JSON.stringify({version: 1, positions, edges, lines}));
  console.log('Verified opening graph:', lines.length, 'labels,', positions.length, 'positions');
}
