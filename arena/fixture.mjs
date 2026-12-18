export function fixture() {
  const white = ['R7', '1R6', '2R5', '3R4', '4R3', '5R2', '6R1'];
  const openings = Array.from({ length: 16 }, (_, i) => {
    const ranks = ['7k', '8', '8', '8', '8', '8', '8', 'K7'];
    ranks[6 - Math.floor(i / 7)] = white[i % 7];
    return { id: 'o' + i, fen: ranks.join('/') + ' w - - 0 1' };
  });
  return {
    runId: 'session1',
    seed: 'example',
    speed: 'rapid',
    initialMs: 600000,
    incrementMs: 0,
    maxPlies: 240,
    maxAttempts: 3,
    engineHash: 'e'.repeat(64),
    rulesHash: 'f'.repeat(64),
    active: { id: 'a', hash: 'a'.repeat(64) },
    candidate: { id: 'c', hash: 'c'.repeat(64) },
    control: { id: 'r', hash: 'd'.repeat(64) },
    openings,
    policy: {
      directMargin: 0.05,
      controlMargin: 0.05,
      alpha: 0.05,
      bootstrapSamples: 4096,
    },
  };
}
