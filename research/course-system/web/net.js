// Thin wrapper around the Rust network compiled to WebAssembly.
export async function loadNet(wasmBytes, weights) {
  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const x = instance.exports;
  const put = (bytes) => { const at = x.alloc(bytes.length); new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes); return bytes.length; };
  if (!x.load(put(weights))) throw new Error('bad network weights');
  const square = (s) => (s ? s.charCodeAt(0) - 97 + 8 * (Number(s[1]) - 1) : -1);
  return {
    // last: opponent's last destination, own: own previous destination (square names or null).
    predict(fen, last = null, own = null) {
      const n = x.predict(put(new TextEncoder().encode(fen)), square(last), square(own));
      const text = new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.output(), n));
      return text ? text.split(',').map((t) => { const [uci, p] = t.split(':'); return { uci, p: Number(p) }; }) : [];
    },
  };
}
