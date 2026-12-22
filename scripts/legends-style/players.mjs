// The 12 Legends. aliases[0] is "Surname, First". Rights stay 'unverified' until a licence reference is recorded.
const p = (id, file, ...aliases) => ({ id, file, aliases, rights: { licenseRef: null, analysis: 'unverified', training: 'unverified', distribution: 'unverified' } });
export const PLAYERS = [
  p('anand', 'Anand.pgn', 'Anand, Viswanathan'),
  p('anderssen', 'Anderssen.pgn', 'Anderssen, Adolf'),
  p('capablanca', 'Capablanca.pgn', 'Capablanca, Jose Raul', 'Capablanca, Jose'),
  p('carlsen', 'Carlsen.pgn', 'Carlsen, Magnus'),
  p('fischer', 'Fischer.pgn', 'Fischer, Robert James', 'Fischer, Robert', 'Fischer, Bobby'),
  p('karpov', 'Karpov.pgn', 'Karpov, Anatoly'),
  p('kasparov', 'Kasparov.pgn', 'Kasparov, Garry', 'Kasparov, Gary'),
  p('marshall', 'Marshall.pgn', 'Marshall, Frank James', 'Marshall, Frank'),
  p('morphy', 'Morphy.pgn', 'Morphy, Paul'),
  p('nakamura', 'Nakamura.pgn', 'Nakamura, Hikaru'),
  p('polgarj', 'PolgarJ.pgn', 'Polgar, Judit'),
  p('tal', 'Tal.pgn', 'Tal, Mihail', 'Tal, Mikhail'),
];
// Explicit block: no profile may be trained from a player whose training right is not 'granted'.
export function assertTrainable(player) {
  if (player?.rights?.training !== 'granted' || !player.rights.licenseRef) {
    throw new Error(`BLOCKED: training rights for ${player?.id} are not proven`);
  }
}
