/** Legal destination markers shared by interactive cm-chessboard instances. */

export interface LegalTarget {
  square: string;
  capture: boolean;
}

/**
 * Return one entry per destination from the live rules position. Promotion choices share a square.
 * Like the opening study, the marker shape follows target-square occupancy, so en passant is a dot.
 */
export function legalTargetsFor(Chess: any, fen: string, from: string): LegalTarget[] {
  try {
    const game = new Chess(fen);
    if (!game.get(from)) return [];
    const bySquare = new Map<string, boolean>();
    for (const move of game.moves({ verbose: true, square: from })) {
      if (move.from !== from) continue;
      bySquare.set(move.to, Boolean(bySquare.get(move.to) || game.get(move.to)));
    }
    return [...bySquare].map(([square, capture]) => ({ square, capture }));
  } catch {
    return [];
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const EMPTY_FILL = '#16392959';
const CAPTURE_STROKE = '#15322665';

/**
 * Attach legal target rendering to a board's real move-input lifecycle. The closures deliberately
 * read the current FEN and gate at selection time so async/game state changes cannot leave stale hints.
 */
export function attachLegalTargets(
  board: any,
  Chess: any,
  getFen: () => string,
  isEnabled: () => boolean = () => true,
): () => void {
  if (!board?.state?.extensionPoints || !board?.view) return () => {};
  const groups = board.view.markersTopLayer;
  if (!groups) return () => {};
  const drawn: SVGElement[] = [];
  let detached = false;
  let activeSquare = '';

  const clear = () => {
    activeSquare = '';
    while (drawn.length) drawn.pop()?.remove();
  };
  const render = (from: string) => {
    clear();
    if (!isEnabled()) return;
    activeSquare = from;
    const targets = legalTargetsFor(Chess, getFen(), from);
    const view = board.view;
    const radius = Math.min(view.squareWidth, view.squareHeight);
    for (const target of targets) {
      const point = view.squareToPoint(target.square);
      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('cx', String(point.x + view.squareWidth / 2));
      circle.setAttribute('cy', String(point.y + view.squareHeight / 2));
      circle.setAttribute('pointer-events', 'none');
      if (target.capture) {
        circle.setAttribute('r', String(radius * 0.456));
        circle.setAttribute('fill', 'none');
        circle.setAttribute('stroke', CAPTURE_STROKE);
        circle.setAttribute('stroke-width', String(radius * 0.069));
      } else {
        circle.setAttribute('r', String(radius * 0.17));
        circle.setAttribute('fill', EMPTY_FILL);
      }
      groups.appendChild(circle);
      drawn.push(circle);
    }
  };
  const onInput = (event: any) => {
    if (event.type === 'moveInputStarted') {
      clear();
      if (!event.moveInputCallbackResult || !event.squareFrom) return;
      render(event.squareFrom);
      return;
    }
    if (event.type === 'validateMoveInput' || event.type === 'moveInputCanceled' || event.type === 'moveInputFinished') clear();
  };
  const redraw = () => { if (activeSquare) render(activeSquare); };
  const onPosition = () => clear();
  const onBoardChange = () => clear();
  const onToggle = (event: any) => { if (!event.enabled) clear(); };
  (board.state.extensionPoints.afterRedrawBoard ||= []).push(redraw);
  board.state.extensionPoints.moveInput ||= [];
  board.state.extensionPoints.positionChanged ||= [];
  board.state.extensionPoints.boardChanged ||= [];
  board.state.extensionPoints.moveInputToggled ||= [];
  board.state.extensionPoints.moveInput.push(onInput);
  board.state.extensionPoints.positionChanged.push(onPosition);
  board.state.extensionPoints.boardChanged.push(onBoardChange);
  board.state.extensionPoints.moveInputToggled.push(onToggle);

  return () => {
    if (detached) return;
    detached = true;
    clear();
    const remove = (name: string, callback: (...args: any[]) => void) => {
      const list = board.state?.extensionPoints?.[name];
      if (!list) return;
      const index = list.indexOf(callback);
      if (index >= 0) list.splice(index, 1);
    };
    remove('afterRedrawBoard', redraw);
    remove('moveInput', onInput);
    remove('positionChanged', onPosition);
    remove('boardChanged', onBoardChange);
    remove('moveInputToggled', onToggle);
  };
}
