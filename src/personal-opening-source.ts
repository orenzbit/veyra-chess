// SPDX-License-Identifier: MIT
import type {ArchivedGame, ArchiveProvider} from './game-archive.js';

export type GameSample = Pick<ArchivedGame, 'source'|'pgn'|'result'|'playerColor'|'playerColorKnown'|'openingUrl'>;
export type Side = 'w'|'b';
export type OpeningSample = {provider: ArchiveProvider, color: Side, name: string, eco: string, moves: string[]};

export function openingLabel(value: unknown): string {
  if (typeof value !== 'string' || value.length > 160 || /[<>\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(value)) return '';
  const name = value.trim().replace(/\s+/g,' ');
  return /[a-z]/i.test(name) && !/^(unknown|unclassified|undefined|null|none|n\/a)$/i.test(name) ? name : '';
}

function chessComName(value: string): string {
  try {
    const url = new URL(value);
    if (!['https://www.chess.com','https://chess.com'].includes(url.origin) || url.username || url.password) return '';
    const slug = /^\/openings\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    if (slug) return openingLabel(decodeURIComponent(slug).replace(/[-_]+/g,' '));
  } catch { /* An ECO URL is metadata only. Never fetch it. */ }
  return '';
}

// Read only main-line SAN. Stop at damage rather than joining unrelated legal moves
// across a broken token, a comment, a side variation or a second game.
export const SAN = /^(O-O(-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?)[+#]?$/;
export const MAX_PLIES = 40;
export function mainline(text: string): string[] {
  let depth = 0, inBrace = false, inComment = false, body = '';
  for (const ch of text) {
    if (inComment) { if (ch === '\n' || ch === '\r') inComment = false; continue; }
    if (inBrace) { if (ch === '}') inBrace = false; continue; }
    if (ch === ';' || ch === '{' || ch === '(') {
      if (!depth) body += ' ';
      if (ch === '(') depth++;
      else if (ch === ';') inComment = true;
      else inBrace = true;
    } else if (ch === ')') {
      if (!depth) break;
      depth--;
    } else if (!depth) {
      if (ch === '[' || ch === '}') break;
      body += ch;
      if (body.length > 4096) break;
    }
  }
  const moves: string[] = [];
  for (let token of body.replace(/\$\d+/g,' ').split(/\s+/)) {
    token = token.replace(/^\d+\.(?:\.\.)?/,'').replace(/[!?]+$/,'').replace(/^0-0(-0)?/,s=>s.replace(/0/g,'O'));
    if (!token || token === '...') continue;
    if (!SAN.test(token)) break;
    moves.push(token);
    if (moves.length >= MAX_PLIES) break;
  }
  return moves;
}

export function openingSample(game: GameSample): OpeningSample | null {
  if (!game || (game.source !== 'chesscom' && game.source !== 'lichess') ||
      !game.playerColorKnown || !['white','black'].includes(game.playerColor) ||
      !['win','loss','draw'].includes(game.result) || typeof game.pgn !== 'string') return null;

  const text = game.pgn.slice(0,65536).trimStart();
  const tags = new Map<string,string>();
  let offset = 0;
  const header = /\[([a-z0-9_]+)\s+"((?:[^"\\\r\n]|\\.)*)"\s*\]\s*/iy;
  while (text[offset] === '[') {
    header.lastIndex = offset;
    const match = header.exec(text);
    if (!match) return null;
    tags.set(match[1].toLowerCase(),match[2].replace(/\\(["\\])/g,'$1'));
    offset = header.lastIndex;
  }
  const tag = (k:string)=>tags.get(k)?.trim() || '';
  if (tag('fen') || tag('setup') === '1' || (tag('variant') && !/^(standard|chess)$/i.test(tag('variant'))) ||
      /aborted|unterminated/i.test(tag('termination')) || tag('result') === '*') return null;
  const eco = /^[A-E]\d{2}$/.test(tag('eco')) ? tag('eco') : '';
  let name = openingLabel(tag('opening'));
  const variation = openingLabel(tag('variation'));
  if (name && variation && !name.includes(variation)) name = openingLabel(name + ': ' + variation);
  if (!name && game.source === 'chesscom') name = chessComName(tag('ecourl') || game.openingUrl || '');
  if (!name && !eco) return null;
  const moves = mainline(text.slice(offset));
  const color = game.playerColor === 'white' ? 'w' : 'b';
  if (moves.length < (color === 'b' ? 2 : 1)) return null;
  return {provider:game.source,color,name,eco,moves};
}
