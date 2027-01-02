export type CalculationStatus = 'evaluated' | 'inconclusive' | 'invalid' | 'error';
export type CalculationFeedback = readonly [string, string];
export interface CalculationResult {
  status: CalculationStatus;
  bestLine: string[];
  acceptedBranches: number[];
  firstMistake: { branchIndex: number; ply: number; played: string; best: string; lossCp: number } | null;
  feedback: CalculationFeedback;
  reason?: string;
}
export interface CalculationOptions { timeoutMs?: number; toleranceCp?: number; signal?: AbortSignal; workerFactory?: () => Worker; }
type PositionRequest = { fen: string; played: string; alternatives: string[] };
const messages = {
  evaluated: ['הקו חוקי ונשאר קרוב להמשך הטוב ביותר.', 'The line is legal and stays close to the strongest continuation.'],
  mistake: ['הסטייה הראשונה היא במסע {ply}: {played}. המשך חזק יותר: {best}.', 'The first inaccuracy is on ply {ply}: {played}. A stronger continuation is {best}.'],
  invalid: ['הקו כולל מסע לא חוקי במסע {ply}.', 'The line contains an illegal move on ply {ply}.'],
  inconclusive: ['לא התקבלה הערכה מלאה מהחיפוש. נסה שוב.', 'The search did not complete a full evaluation. Try again.'],
  error: ['החיפוש לא זמין כרגע. אפשר לנסות שוב.', 'The search is unavailable right now. Try again.'],
} as const;
const uci = (m: any) => `${m.from}${m.to}${m.promotion || ''}`;

/** Evaluates user supplied UCI branches. Legal alternatives are accepted within toleranceCp at every ply. */
export async function evaluateCalculation(ChessCtor: any, fen: string, branches: string[][], options: CalculationOptions = {}): Promise<CalculationResult> {
  const fail = (status: CalculationStatus, reason?: string): CalculationResult => ({ status, bestLine: [], acceptedBranches: [], firstMistake: null, feedback: messages[status], ...(reason ? { reason } : {}) });
  if (typeof ChessCtor !== 'function' || typeof fen !== 'string' || !Array.isArray(branches) || !branches.length || branches.some(b => !Array.isArray(b) || !b.length || b.some(m => typeof m !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)))) return fail('invalid', 'bad-input');
  const requests: PositionRequest[] = [];
  try {
    for (let branchIndex = 0; branchIndex < branches.length; branchIndex++) {
      const branch = branches[branchIndex];
      const game = new ChessCtor(fen);
      for (let ply = 0; ply < branch.length; ply++) {
        const legal = game.moves({ verbose: true });
        const alternatives = legal.map(uci);
        if (!alternatives.includes(branch[ply])) return { ...fail('invalid', 'illegal-move'), firstMistake: { branchIndex, ply: ply + 1, played: branch[ply], best: '', lossCp: 0 }, feedback: [messages.invalid[0].replace('{ply}', String(ply + 1)), messages.invalid[1].replace('{ply}', String(ply + 1))] };
        requests.push({ fen: game.fen(), played: branch[ply], alternatives });
        const move = game.move({ from: branch[ply].slice(0, 2), to: branch[ply].slice(2, 4), ...(branch[ply][4] ? { promotion: branch[ply][4] } : {}) });
        if (!move) return fail('invalid', 'illegal-move');
      }
    }
  } catch { return fail('invalid', 'invalid-position'); }
  if (options.signal?.aborted) return fail('error', 'aborted');
  let worker: Worker | undefined;
  try {
    worker = options.workerFactory ? options.workerFactory() : new Worker(new URL('./vision-calculation-worker.js', import.meta.url), { type: 'module' });
    const response = await new Promise<any>((resolve, reject) => {
      let settled = false;
      const finish = (fn: (v: any) => void, value: any) => { if (settled) return; settled = true; clearTimeout(timer); options.signal?.removeEventListener('abort', onAbort); fn(value); };
      const onAbort = () => finish(reject, new Error('aborted'));
      const timer = setTimeout(() => finish(reject, new Error('timeout')), Math.max(1000, Math.min(30000, options.timeoutMs || 12000)));
      options.signal?.addEventListener('abort', onAbort, { once: true });
      worker!.onmessage = e => { if (e.data?.type === 'result') finish(resolve, e.data); else if (e.data?.type === 'error') finish(reject, new Error(e.data.message || 'worker-error')); };
      worker!.onerror = () => finish(reject, new Error('worker-error'));
      worker!.postMessage({ type: 'evaluate', requests, toleranceCp: options.toleranceCp ?? 90 });
    });
    if (!response.complete) return fail('inconclusive', 'incomplete-search');
    const accepted = new Set<number>(); let firstMistake: CalculationResult['firstMistake'] = null;
    let rowOffset = 0;
    for (let bi = 0; bi < branches.length; bi++) {
      const rows = response.rows.slice(rowOffset, rowOffset + branches[bi].length);
      rowOffset += branches[bi].length;
      const miss = rows.findIndex((r: any) => !r.complete || r.lossCp > (options.toleranceCp ?? 90));
      if (miss < 0) accepted.add(bi);
      else if (!firstMistake || miss < firstMistake.ply - 1) firstMistake = { branchIndex: bi, ply: miss + 1, played: rows[miss].played, best: rows[miss].best, lossCp: Math.max(0, Math.round(rows[miss].lossCp || 0)) };
    }
    const bestLine = branches[0].slice();
    if (firstMistake) return { status: 'evaluated', bestLine, acceptedBranches: [...accepted], firstMistake,
      feedback: [messages.mistake[0].replace('{ply}', String(firstMistake.ply)).replace('{played}', firstMistake.played).replace('{best}', firstMistake.best), messages.mistake[1].replace('{ply}', String(firstMistake.ply)).replace('{played}', firstMistake.played).replace('{best}', firstMistake.best)] };
    return { status: 'evaluated', bestLine, acceptedBranches: [...accepted], firstMistake: null, feedback: messages.evaluated };
  } catch (error: any) {
    const reason = String(error?.message || error);
    return fail(reason === 'timeout' ? 'inconclusive' : 'error', reason);
  }
  finally { worker?.terminate(); }
}
