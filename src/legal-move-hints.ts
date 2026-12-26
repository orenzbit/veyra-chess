// Legal destination hints for board input: every board supplies its exact position,
// so dots/rings match its validator (turn, castling, en passant, pins, trained side).
export interface LegalMoveHint { to: string; captured?: string }

export function legalMoveHints(ChessCtor: any, fen: string, square: string): LegalMoveHint[] {
  try {
    const moves = new ChessCtor(fen).moves({ square, verbose: true }) || [];
    const seen = new Set<string>();
    const out: LegalMoveHint[] = [];
    for (const m of moves) {
      if (!m?.to || seen.has(m.to)) continue; // promotion variants share one destination
      seen.add(m.to);
      out.push({ to: m.to, captured: m.captured || undefined });
    }
    return out;
  } catch {
    return [];
  }
}
