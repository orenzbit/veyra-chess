//! Policy network: a two-layer trunk over the position, and a score for every legal move.
use crate::features::{Sample, MoveX, INPUTS, MF};

pub const H1: usize = 256;
pub const H2: usize = 192;
pub const U: usize = 48;
pub const OUT: usize = 64 + 384 + U;

// Offsets inside the flat parameter vector.
pub const W1: usize = 0;
pub const B1: usize = W1 + INPUTS * H1;
pub const W2: usize = B1 + H1;
pub const B2: usize = W2 + H2 * H1;
pub const W3: usize = B2 + H2;
pub const B3: usize = W3 + OUT * H2;
pub const A: usize = B3 + OUT;
pub const AB: usize = A + U * MF;
pub const WU: usize = AB + U;
pub const PARAMS: usize = WU + U;

pub struct Rng(pub u64);
impl Rng {
    pub fn next(&mut self) -> u64 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; self.0 }
    pub fn unit(&mut self) -> f32 { (self.next() >> 40) as f32 / (1u64 << 24) as f32 }
    pub fn below(&mut self, n: usize) -> usize { (self.next() % n as u64) as usize }
}

pub fn init(seed: u64) -> Vec<f32> {
    let mut r = Rng(seed | 1);
    let mut p = vec![0f32; PARAMS];
    let mut fill = |from: usize, to: usize, scale: f32, r: &mut Rng| for v in &mut p[from..to] { *v = (r.unit() * 2.0 - 1.0) * scale; };
    fill(W1, B1, 0.08, &mut r);
    fill(W2, B2, (6.0f32 / H1 as f32).sqrt(), &mut r);
    fill(W3, B3, 0.02, &mut r);
    fill(A, AB, (6.0f32 / MF as f32).sqrt() * 0.6, &mut r);
    fill(WU, PARAMS, 0.1, &mut r);
    p
}

#[inline]
fn dot(a: &[f32], b: &[f32]) -> f32 {
    let mut s = [0f32; 8];
    let (ac, bc) = (a.chunks_exact(8), b.chunks_exact(8));
    let tail: f32 = ac.remainder().iter().zip(bc.remainder()).map(|(x, y)| x * y).sum();
    for (x, y) in ac.zip(bc) { for i in 0..8 { s[i] += x[i] * y[i]; } }
    s.iter().sum::<f32>() + tail
}
#[inline]
fn axpy(y: &mut [f32], a: f32, x: &[f32]) { for (y, x) in y.iter_mut().zip(x) { *y += a * x; } }

struct Trunk { h1: [f32; H1], h2: [f32; H2], out: [f32; OUT] }

fn rows(moves: &[MoveX]) -> Vec<usize> {
    let mut r: Vec<usize> = moves.iter().flat_map(|m| [m.from as usize, 64 + m.to as usize]).chain(64 + 384..OUT).collect();
    r.sort_unstable(); r.dedup(); r
}

fn trunk(p: &[f32], x: &[u16], rows: &[usize], drop: Option<(&mut Rng, f32)>) -> Trunk {
    let mut t = Trunk { h1: [0.0; H1], h2: [0.0; H2], out: [0.0; OUT] };
    t.h1.copy_from_slice(&p[B1..B1 + H1]);
    for &i in x { axpy(&mut t.h1, 1.0, &p[W1 + i as usize * H1..W1 + (i as usize + 1) * H1]); }
    let mut drop = drop;
    for v in &mut t.h1 {
        *v = v.max(0.0);
        if let Some((r, q)) = drop.as_mut() { *v = if r.unit() < *q { 0.0 } else { *v / (1.0 - *q) }; }
    }
    for j in 0..H2 {
        let mut v = (p[B2 + j] + dot(&p[W2 + j * H1..W2 + (j + 1) * H1], &t.h1)).max(0.0);
        if let Some((r, q)) = drop.as_mut() { v = if r.unit() < *q { 0.0 } else { v / (1.0 - *q) }; }
        t.h2[j] = v;
    }
    for &k in rows { t.out[k] = p[B3 + k] + dot(&p[W3 + k * H2..W3 + (k + 1) * H2], &t.h2); }
    t
}

fn hidden(p: &[f32], m: &MoveX) -> [f32; U] {
    let mut u = [0f32; U];
    u.copy_from_slice(&p[AB..AB + U]);
    for (j, &v) in m.f.iter().enumerate() { if v != 0.0 { for k in 0..U { u[k] += p[A + k * MF + j] * v; } } }
    for v in &mut u { *v = v.max(0.0); }
    u
}

fn softmax(s: &mut [f32]) {
    let max = s.iter().cloned().fold(f32::MIN, f32::max);
    let mut sum = 0.0;
    for v in s.iter_mut() { *v = (*v - max).exp(); sum += *v; }
    for v in s.iter_mut() { *v /= sum; }
}

fn score(p: &[f32], t: &Trunk, m: &MoveX, u: &[f32; U]) -> f32 {
    let mut s = t.out[m.from as usize] + t.out[64 + m.to as usize];
    for k in 0..U { s += u[k] * (p[WU + k] + t.out[448 + k]); }
    s
}

/// Probability of every legal move, in the order given.
pub fn predict(p: &[f32], x: &[u16], moves: &[MoveX]) -> Vec<f32> {
    let t = trunk(p, x, &rows(moves), None);
    let mut s: Vec<f32> = moves.iter().map(|m| score(p, &t, m, &hidden(p, m))).collect();
    softmax(&mut s);
    s
}

/// Adds this sample's gradient into `g`, returns the cross-entropy loss.
pub fn backward(p: &[f32], s: &Sample, g: &mut [f32], rng: &mut Rng, q: f32) -> f32 {
    let rows = rows(&s.moves);
    let t = trunk(p, &s.x, &rows, Some((rng, q)));
    let us: Vec<[f32; U]> = s.moves.iter().map(|m| hidden(p, m)).collect();
    let mut pr: Vec<f32> = s.moves.iter().zip(&us).map(|(m, u)| score(p, &t, m, u)).collect();
    softmax(&mut pr);
    let loss = -(pr[s.target].max(1e-9)).ln();
    let mut dout = [0f32; OUT];
    for (i, (m, u)) in s.moves.iter().zip(&us).enumerate() {
        let d = pr[i] - if i == s.target { 1.0 } else { 0.0 };
        if d.abs() < 1e-5 { continue; }
        dout[m.from as usize] += d;
        dout[64 + m.to as usize] += d;
        for k in 0..U {
            if u[k] <= 0.0 { continue; }
            dout[448 + k] += d * u[k];
            g[WU + k] += d * u[k];
            let du = d * (p[WU + k] + t.out[448 + k]);
            g[AB + k] += du;
            axpy(&mut g[A + k * MF..A + (k + 1) * MF], du, &m.f);
        }
    }
    let mut dh2 = [0f32; H2];
    for &k in &rows {
        let d = dout[k];
        if d == 0.0 { continue; }
        g[B3 + k] += d;
        axpy(&mut g[W3 + k * H2..W3 + (k + 1) * H2], d, &t.h2);
        axpy(&mut dh2, d, &p[W3 + k * H2..W3 + (k + 1) * H2]);
    }
    let mut dh1 = [0f32; H1];
    for j in 0..H2 {
        if t.h2[j] <= 0.0 { continue; } // also covers dropped units
        let d = dh2[j] / (1.0 - q);
        g[B2 + j] += d;
        axpy(&mut g[W2 + j * H1..W2 + (j + 1) * H1], d, &t.h1);
        axpy(&mut dh1, d, &p[W2 + j * H1..W2 + (j + 1) * H1]);
    }
    for i in 0..H1 { dh1[i] = if t.h1[i] > 0.0 { dh1[i] / (1.0 - q) } else { 0.0 }; }
    axpy(&mut g[B1..B1 + H1], 1.0, &dh1);
    for &i in &s.x { axpy(&mut g[W1 + i as usize * H1..W1 + (i as usize + 1) * H1], 1.0, &dh1); }
    loss
}

pub struct Adam { m: Vec<f32>, v: Vec<f32>, t: i32 }
impl Adam {
    pub fn new() -> Adam { Adam { m: vec![0.0; PARAMS], v: vec![0.0; PARAMS], t: 0 } }
    pub fn step(&mut self, p: &mut [f32], g: &[f32], n: usize, lr: f32, decay: f32) {
        self.t += 1;
        let (b1, b2) = (0.9f32, 0.999f32);
        let lr = lr * (1.0 - b2.powi(self.t)).sqrt() / (1.0 - b1.powi(self.t));
        let inv = 1.0 / n as f32;
        for i in 0..PARAMS {
            let gi = g[i] * inv;
            self.m[i] = b1 * self.m[i] + (1.0 - b1) * gi;
            self.v[i] = b2 * self.v[i] + (1.0 - b2) * gi * gi;
            p[i] -= lr * (self.m[i] / (self.v[i].sqrt() + 1e-8)) + lr * decay * p[i] * 0.01;
        }
    }
}

pub fn to_bytes(p: &[f32]) -> Vec<u8> {
    let mut out = b"VTN2".to_vec();
    for v in p { out.extend_from_slice(&v.to_le_bytes()); }
    out
}
pub fn from_bytes(b: &[u8]) -> Option<Vec<f32>> {
    if b.len() != 4 + PARAMS * 4 || &b[..4] != b"VTN2" { return None; }
    Some(b[4..].chunks_exact(4).map(|c| f32::from_le_bytes(c.try_into().unwrap())).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn gradient_matches_finite_differences() {
        let b = crate::board::Board::from_fen("r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 1").unwrap();
        let legal = b.legal();
        let (x, moves) = crate::features::extract(&b, Some(26), None, &legal, false);
        let s = Sample { x, moves, target: 3 };
        let mut p = init(7);
        let mut g = vec![0f32; PARAMS];
        backward(&p, &s, &mut g, &mut Rng(1), 0.0);
        let loss = |p: &[f32]| -(predict(p, &s.x, &s.moves)[s.target]).ln();
        let mut checked = 0;
        for start in [W1 + s.x[0] as usize * H1, B1, W2, B2, W3 + s.moves[3].from as usize * H2, B3 + s.moves[3].from as usize, A, AB, WU] {
            // the largest gradient in the block is the one most worth checking
            let i = (start..start + 48.min(PARAMS - start)).max_by(|&a, &b| g[a].abs().total_cmp(&g[b].abs())).unwrap();
            if g[i].abs() < 1e-3 { continue; }
            let keep = p[i];
            p[i] = keep + 1e-2; let up = loss(&p);
            p[i] = keep - 1e-2; let down = loss(&p);
            p[i] = keep;
            let num = (up - down) / 2e-2;
            assert!((num - g[i]).abs() < 0.05 * g[i].abs() + 3e-3, "param {i}: numeric {num} vs analytic {}", g[i]);
            checked += 1;
        }
        assert!(checked >= 5, "only {checked} checked");
    }
}
