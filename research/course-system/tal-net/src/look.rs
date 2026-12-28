//! A very small look-ahead (one reply, then captures) so the network knows which moves drop material.
use crate::board::*;

const PV: [i32; 7] = [0, 100, 310, 325, 500, 950, 0];

/// Static score in centipawns for the side to move.
pub fn eval(b: &Board) -> i32 {
    let (mut s, mut heavy) = (0, 0);
    for &p in &b.sq { if p.abs() >= N && p.abs() <= Q { heavy += VAL[p.abs() as usize]; } }
    for i in 0..64 {
        let p = b.sq[i];
        if p == 0 { continue; }
        let (f, r) = ((i % 8) as i32, (i / 8) as i32);
        let rel = if p > 0 { r } else { 7 - r };
        let central = 6 - ((2 * f - 7).abs() + (2 * r - 7).abs()) / 2;
        let kind = p.abs();
        let mut v = PV[kind as usize];
        v += match kind {
            P => rel * 4 + if (2..=5).contains(&f) { rel * 3 } else { 0 },
            N => central * 8,
            B => central * 4,
            R => if rel == 6 { 20 } else { 0 },
            Q => central,
            _ => if heavy > 26 { -central * 6 - rel * 10 } else { central * 8 },
        };
        s += if p > 0 { v } else { -v };
    }
    if b.white { s } else { -s }
}

fn quiet(b: &Board, mut alpha: i32, beta: i32, depth: u32) -> i32 {
    let stand = eval(b);
    if stand >= beta || depth == 0 { return stand; }
    alpha = alpha.max(stand);
    let mut moves = Vec::with_capacity(48);
    b.pseudo(&mut moves);
    moves.retain(|&m| b.sq[m.to as usize] != 0 || m.promo == Q);
    moves.sort_by_key(|m| PV[b.sq[m.from as usize].unsigned_abs() as usize] - 10 * PV[b.sq[m.to as usize].unsigned_abs() as usize]);
    for m in moves {
        let victim = b.sq[m.to as usize].unsigned_abs() as usize;
        if victim == K as usize { return 30000; }
        if m.promo == 0 && stand + PV[victim] + 200 < alpha { continue; }
        let n = b.play(m);
        if n.attacked(n.king(b.white), n.white) { continue; }
        let v = -quiet(&n, -beta, -alpha, depth - 1);
        if v >= beta { return v; }
        alpha = alpha.max(v);
    }
    alpha
}

/// Score of the position after a move, from the mover's side: the opponent gets one reply, then captures.
pub fn after(n: &Board) -> i32 {
    let mut moves = Vec::with_capacity(48);
    n.pseudo(&mut moves);
    moves.sort_by_key(|m| -PV[n.sq[m.to as usize].unsigned_abs() as usize]);
    let (mut best, mut any) = (-32000, false);
    for m in moves {
        let r = n.play(m);
        if r.attacked(r.king(n.white), r.white) { continue; }
        any = true;
        best = best.max(-quiet(&r, -32000, -best, 4));
    }
    if !any { return if n.in_check() { 30000 } else { 0 }; }
    -best
}
