//! What the network sees. Everything is viewed from the side to move (board flipped for Black).
use crate::board::*;

pub const INPUTS: usize = 964;
pub const MF: usize = 49;

#[derive(Clone)]
pub struct MoveX { pub from: u16, pub to: u16, pub f: [f32; MF] }
#[derive(Clone)]
pub struct Sample { pub x: Vec<u16>, pub moves: Vec<MoveX>, pub target: usize }

fn cheb(a: usize, b: usize) -> i32 { ((a % 8) as i32 - (b % 8) as i32).abs().max(((a / 8) as i32 - (b / 8) as i32).abs()) }
fn center(a: usize) -> f32 { let f = (a % 8) as f32 - 3.5; let r = (a / 8) as f32 - 3.5; (f.abs() + r.abs()) / 7.0 }

/// Most valuable piece of `white` that the opponent can win on the spot (attacked and exchange is profitable).
fn hanging(b: &Board, white: bool) -> i32 {
    let mut probe = *b; probe.white = !white; // opponent to capture
    let mut worst = 0;
    for s in 0..64 {
        let p = b.sq[s];
        if p == 0 || (p > 0) != white || p.abs() == K { continue; }
        if VAL[p.abs() as usize] > worst && probe.attacked(s, !white) { worst = worst.max(probe.exchange(s)); }
    }
    worst
}

/// `mirror` flips files (used only for extra training data when nobody can castle).
pub fn extract(b: &Board, last_to: Option<u8>, own_last: Option<u8>, legal: &[Move], mirror: bool) -> (Vec<u16>, Vec<MoveX>) {
    let w = b.white;
    let flip = |s: usize| { let s = if w { s } else { s ^ 56 }; if mirror { s ^ 7 } else { s } };
    let mut x = Vec::with_capacity(100);
    for s in 0..64 {
        let p = b.sq[s];
        if p != 0 { x.push(((if (p > 0) == w { 0 } else { 6 } + p.abs() as usize - 1) * 64 + flip(s)) as u16); }
        if b.attacked(s, !w) { x.push((768 + flip(s)) as u16); }
        if b.attacked(s, w) { x.push((832 + flip(s)) as u16); }
    }
    let (own, opp) = if w { ((1u8, 2u8), (4u8, 8u8)) } else { ((4, 8), (1, 2)) };
    for (i, bit) in [own.0, own.1, opp.0, opp.1].into_iter().enumerate() { if b.castle & bit != 0 { x.push((896 + i) as u16); } }
    if let Some(l) = last_to { x.push((900 + flip(l as usize)) as u16); }

    let their_king = b.king(!w);
    let my_king = b.king(w);
    let hang_before = hanging(b, w);
    let opp_hang_before = { let mut n = *b; n.white = !w; hanging(&n, !w) };
    let mut zone = Vec::with_capacity(9);
    zone.push(their_king);
    let mut tmp = Vec::with_capacity(28);
    let mut probe = *b; probe.sq[their_king] = if w { -K } else { K }; probe.attacks_from(their_king, &mut zone);

    let looks: Vec<i32> = legal.iter().map(|&m| crate::look::after(&b.play(m))).collect();
    let top = looks.iter().copied().max().unwrap_or(0);
    let now = crate::look::eval(b);

    let moves = legal.iter().zip(&looks).map(|(&m, &look)| {
        let (from, to) = (m.from as usize, m.to as usize);
        let piece = b.sq[from].unsigned_abs() as usize;
        let n = b.play(m);
        let mut f = [0f32; MF];
        let cap = b.is_capture(m);
        let captured = if !cap { 0 } else if b.sq[to] == 0 { 1 } else { b.sq[to].unsigned_abs() as usize };
        f[0] = cap as u8 as f32;
        if captured >= 1 && captured <= 5 { f[captured] = 1.0; }
        f[5 + piece] = 1.0; // 6..=11
        let check = n.in_check();
        f[12] = check as u8 as f32;
        f[13] = (check && n.legal().is_empty()) as u8 as f32;
        let see = b.see(m);
        f[14] = (see > 0) as u8 as f32;
        f[15] = (see < 0) as u8 as f32;
        f[16] = see as f32 / 5.0;
        let from_attacked = b.attacked(from, !w);
        let to_attacked = n.attacked(to, !w);
        let defended = { let mut t = n; t.sq[to] = 0; t.attacked(to, w) };
        f[17] = from_attacked as u8 as f32;
        f[18] = to_attacked as u8 as f32;
        f[19] = defended as u8 as f32;
        let pawn_hits = |s: usize| -> bool {
            let r = (s / 8) as i32 + if w { 1 } else { -1 };
            if !(0..8).contains(&r) { return false; }
            [-1i32, 1].iter().any(|df| { let file = (s % 8) as i32 + df; (0..8).contains(&file) && n.sq[(r * 8 + file) as usize] == if w { -P } else { P } })
        };
        f[20] = pawn_hits(to) as u8 as f32;
        f[21] = (last_to == Some(m.to) && cap) as u8 as f32;
        f[22] = b.is_castle(m) as u8 as f32;
        f[23] = (m.promo == Q) as u8 as f32;
        let rank = |s: usize| if w { (s / 8) as i32 } else { 7 - (s / 8) as i32 };
        f[24] = (rank(to) - rank(from)) as f32 / 4.0;
        f[25] = center(to);
        f[26] = center(from) - center(to);
        f[27] = (cheb(from, their_king) - cheb(to, their_king)) as f32 / 4.0;
        f[28] = (cheb(from, my_king) - cheb(to, my_king)) as f32 / 4.0;
        f[29] = (rank(to) >= 4) as u8 as f32;
        tmp.clear();
        n.attacks_from(to, &mut tmp);
        let me = VAL[piece];
        let mut threat = 0;
        for &t in &tmp {
            let q = n.sq[t];
            if q != 0 && (q > 0) != w && q.abs() != K {
                let v = VAL[q.abs() as usize];
                let gain = if !n.attacked(t, !w) { v } else { v - me };
                threat = threat.max(gain);
            }
        }
        f[30] = threat as f32 / 5.0;
        f[31] = tmp.iter().filter(|t| zone.contains(t)).count() as f32 / 3.0;
        let hang_after = hanging(&n, w);
        f[32] = hang_after as f32 / 5.0;
        f[33] = (hang_before - hang_after) as f32 / 5.0;
        let opp_hang_after = hanging(&n, !w);
        f[34] = (opp_hang_after - opp_hang_before) as f32 / 5.0;
        let passed = piece == P as usize && {
            (0..64).all(|s| n.sq[s] != if w { -P } else { P } || (rank(s) <= rank(to)) || ((s % 8) as i32 - (to % 8) as i32).abs() > 1)
        };
        f[35] = passed as u8 as f32;
        f[36] = (rank(to) as f32 / 7.0) * (piece == P as usize) as u8 as f32;
        f[37] = (rank(from) == 0 && (piece == N as usize || piece == B as usize)) as u8 as f32;
        let open = |file: usize| (0..8).all(|r| n.sq[r * 8 + file].abs() != P);
        f[38] = (piece == R as usize && open(to % 8)) as u8 as f32;
        f[39] = (piece == P as usize && ((from % 8) as i32 - (their_king % 8) as i32).abs() <= 1) as u8 as f32;
        f[40] = (piece == P as usize && ((from % 8) as i32 - (my_king % 8) as i32).abs() <= 1) as u8 as f32;
        f[41] = (own_last == Some(m.from)) as u8 as f32;
        f[42] = if check && see >= 0 { 1.0 } else { 0.0 };
        f[43] = 1.0;
        let behind = (top - look) as f32;
        f[44] = (behind / 100.0).min(6.0) / 3.0;
        f[45] = (behind <= 0.0) as u8 as f32;
        f[46] = (behind <= 30.0) as u8 as f32;
        f[47] = (behind > 150.0) as u8 as f32;
        f[48] = ((look - now) as f32 / 300.0).clamp(-3.0, 3.0);
        let pi = piece - 1;
        MoveX { from: flip(from) as u16, to: (pi * 64 + flip(to)) as u16, f }
    }).collect();
    (x, moves)
}
