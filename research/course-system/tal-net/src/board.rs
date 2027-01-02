//! Chess rules: mailbox board, legal moves, attacks, static exchange. No third-party code.
pub const P: i8 = 1; pub const N: i8 = 2; pub const B: i8 = 3; pub const R: i8 = 4; pub const Q: i8 = 5; pub const K: i8 = 6;
pub const VAL: [i32; 7] = [0, 1, 3, 3, 5, 9, 100];

#[derive(Clone, Copy, PartialEq)]
pub struct Board { pub sq: [i8; 64], pub white: bool, pub castle: u8, pub ep: i8 }

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Move { pub from: u8, pub to: u8, pub promo: i8 }

const KN: [(i32, i32); 8] = [(1, 2), (2, 1), (2, -1), (1, -2), (-1, -2), (-2, -1), (-2, 1), (-1, 2)];
const DIAG: [(i32, i32); 4] = [(1, 1), (1, -1), (-1, -1), (-1, 1)];
const ORTH: [(i32, i32); 4] = [(1, 0), (0, -1), (-1, 0), (0, 1)];
const ALL: [(i32, i32); 8] = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)];

#[inline]
fn at(s: usize, df: i32, dr: i32) -> Option<usize> {
    let f = (s % 8) as i32 + df; let r = (s / 8) as i32 + dr;
    if (0..8).contains(&f) && (0..8).contains(&r) { Some((r * 8 + f) as usize) } else { None }
}

pub fn square_name(s: u8) -> String { format!("{}{}", (b'a' + s % 8) as char, s / 8 + 1) }
pub fn parse_square(t: &[u8]) -> Option<u8> {
    if t.len() < 2 || !(b'a'..=b'h').contains(&t[0]) || !(b'1'..=b'8').contains(&t[1]) { return None; }
    Some((t[1] - b'1') * 8 + (t[0] - b'a'))
}
impl Move {
    pub fn uci(&self) -> String {
        let p = match self.promo { N => "n", B => "b", R => "r", Q => "q", _ => "" };
        format!("{}{}{}", square_name(self.from), square_name(self.to), p)
    }
}

impl Board {
    pub fn start() -> Board { Board::from_fen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1").unwrap() }
    pub fn from_fen(fen: &str) -> Option<Board> {
        let mut it = fen.split_whitespace();
        let mut b = Board { sq: [0; 64], white: true, castle: 0, ep: -1 };
        let (mut r, mut f) = (7i32, 0i32);
        for c in it.next()?.chars() {
            match c {
                '/' => { r -= 1; f = 0; }
                '1'..='8' => f += c as i32 - '0' as i32,
                _ => {
                    let p = match c.to_ascii_lowercase() { 'p' => P, 'n' => N, 'b' => B, 'r' => R, 'q' => Q, 'k' => K, _ => return None };
                    if !(0..8).contains(&r) || !(0..8).contains(&f) { return None; }
                    b.sq[(r * 8 + f) as usize] = if c.is_ascii_uppercase() { p } else { -p };
                    f += 1;
                }
            }
        }
        b.white = it.next().unwrap_or("w") == "w";
        for c in it.next().unwrap_or("-").chars() { match c { 'K' => b.castle |= 1, 'Q' => b.castle |= 2, 'k' => b.castle |= 4, 'q' => b.castle |= 8, _ => {} } }
        b.ep = parse_square(it.next().unwrap_or("-").as_bytes()).map(|s| s as i8).unwrap_or(-1);
        Some(b)
    }
    pub fn fen(&self) -> String {
        let mut rows = Vec::new();
        for r in (0..8).rev() {
            let (mut row, mut gap) = (String::new(), 0);
            for f in 0..8 {
                let p = self.sq[r * 8 + f];
                if p == 0 { gap += 1; continue; }
                if gap > 0 { row.push_str(&gap.to_string()); gap = 0; }
                let c = b" pnbrqk"[p.unsigned_abs() as usize] as char;
                row.push(if p > 0 { c.to_ascii_uppercase() } else { c });
            }
            if gap > 0 { row.push_str(&gap.to_string()); }
            rows.push(row);
        }
        let mut c = String::new();
        for (bit, ch) in [(1u8, 'K'), (2, 'Q'), (4, 'k'), (8, 'q')] { if self.castle & bit != 0 { c.push(ch); } }
        let ep = if self.ep >= 0 { square_name(self.ep as u8) } else { "-".into() };
        format!("{} {} {} {} 0 1", rows.join("/"), if self.white { "w" } else { "b" }, if c.is_empty() { "-".into() } else { c }, ep)
    }
    /// Identity of a position for "has this been seen" checks.
    pub fn key(&self) -> u64 {
        let mut h = 0xcbf29ce484222325u64;
        let mut mix = |v: u8| { h ^= v as u64; h = h.wrapping_mul(0x100000001b3); };
        for &p in &self.sq { mix(p as u8); }
        mix(self.white as u8); mix(self.castle);
        h
    }
    /// Smallest-valued attacker of `s` belonging to `by_white`.
    pub fn attacker(&self, s: usize, by_white: bool) -> Option<usize> {
        let side = if by_white { 1i8 } else { -1 };
        let dr = if by_white { -1 } else { 1 };
        for df in [-1, 1] { if let Some(t) = at(s, df, dr) { if self.sq[t] == side * P { return Some(t); } } }
        for (df, dr) in KN { if let Some(t) = at(s, df, dr) { if self.sq[t] == side * N { return Some(t); } } }
        let slide = |dirs: &[(i32, i32)], piece: i8| -> Option<usize> {
            for &(df, dr) in dirs {
                let mut c = s;
                while let Some(t) = at(c, df, dr) {
                    if self.sq[t] != 0 { if self.sq[t] == side * piece { return Some(t); } break; }
                    c = t;
                }
            }
            None
        };
        if let Some(t) = slide(&DIAG, B) { return Some(t); }
        if let Some(t) = slide(&ORTH, R) { return Some(t); }
        if let Some(t) = slide(&DIAG, Q).or_else(|| slide(&ORTH, Q)) { return Some(t); }
        for (df, dr) in ALL { if let Some(t) = at(s, df, dr) { if self.sq[t] == side * K { return Some(t); } } }
        None
    }
    pub fn attacked(&self, s: usize, by_white: bool) -> bool { self.attacker(s, by_white).is_some() }
    pub fn king(&self, white: bool) -> usize { let k = if white { K } else { -K }; self.sq.iter().position(|&p| p == k).unwrap_or(0) }
    pub fn in_check(&self) -> bool { self.attacked(self.king(self.white), !self.white) }

    /// Squares the piece on `s` attacks.
    pub fn attacks_from(&self, s: usize, out: &mut Vec<usize>) {
        let p = self.sq[s];
        match p.abs() {
            P => { let dr = if p > 0 { 1 } else { -1 }; for df in [-1, 1] { if let Some(t) = at(s, df, dr) { out.push(t); } } }
            N => for (df, dr) in KN { if let Some(t) = at(s, df, dr) { out.push(t); } },
            K => for (df, dr) in ALL { if let Some(t) = at(s, df, dr) { out.push(t); } },
            0 => {}
            k => {
                let dirs: &[(i32, i32)] = if k == B { &DIAG } else if k == R { &ORTH } else { &ALL };
                for &(df, dr) in dirs { let mut c = s; while let Some(t) = at(c, df, dr) { out.push(t); if self.sq[t] != 0 { break; } c = t; } }
            }
        }
    }

    pub fn pseudo(&self, out: &mut Vec<Move>) {
        let side = if self.white { 1i8 } else { -1 };
        let mut tmp = Vec::with_capacity(28);
        for s in 0..64 {
            let p = self.sq[s];
            if p.signum() != side { continue; }
            let from = s as u8;
            if p.abs() == P {
                let dr = if self.white { 1 } else { -1 };
                let last = if self.white { 7 } else { 0 };
                let home = if self.white { 1 } else { 6 };
                let add = |t: usize, out: &mut Vec<Move>| {
                    if t / 8 == last { for pr in [Q, R, B, N] { out.push(Move { from, to: t as u8, promo: pr }); } }
                    else { out.push(Move { from, to: t as u8, promo: 0 }); }
                };
                if let Some(t) = at(s, 0, dr) {
                    if self.sq[t] == 0 {
                        add(t, out);
                        if s / 8 == home { if let Some(u) = at(t, 0, dr) { if self.sq[u] == 0 { out.push(Move { from, to: u as u8, promo: 0 }); } } }
                    }
                }
                for df in [-1, 1] {
                    if let Some(t) = at(s, df, dr) { if self.sq[t].signum() == -side || t as i8 == self.ep { add(t, out); } }
                }
                continue;
            }
            tmp.clear();
            self.attacks_from(s, &mut tmp);
            for &t in &tmp { if self.sq[t].signum() != side { out.push(Move { from, to: t as u8, promo: 0 }); } }
            if p.abs() == K {
                let base = if self.white { 0 } else { 56 };
                let (ks, qs) = if self.white { (1u8, 2u8) } else { (4, 8) };
                if s == base + 4 && !self.attacked(s, !self.white) {
                    if self.castle & ks != 0 && self.sq[base + 7] == side * R && self.sq[base + 5] == 0 && self.sq[base + 6] == 0 && !self.attacked(base + 5, !self.white) {
                        out.push(Move { from, to: (base + 6) as u8, promo: 0 });
                    }
                    if self.castle & qs != 0 && self.sq[base] == side * R && self.sq[base + 1] == 0 && self.sq[base + 2] == 0 && self.sq[base + 3] == 0 && !self.attacked(base + 3, !self.white) {
                        out.push(Move { from, to: (base + 2) as u8, promo: 0 });
                    }
                }
            }
        }
    }

    pub fn is_capture(&self, m: Move) -> bool { self.sq[m.to as usize] != 0 || self.is_ep(m) }
    fn is_ep(&self, m: Move) -> bool { self.sq[m.from as usize].abs() == P && m.to as i8 == self.ep && m.from % 8 != m.to % 8 && self.sq[m.to as usize] == 0 }
    pub fn is_castle(&self, m: Move) -> bool { self.sq[m.from as usize].abs() == K && (m.from as i32 - m.to as i32).abs() == 2 }

    pub fn play(&self, m: Move) -> Board {
        let mut b = *self;
        let (from, to) = (m.from as usize, m.to as usize);
        let p = b.sq[from];
        if self.is_ep(m) { b.sq[if self.white { to - 8 } else { to + 8 }] = 0; }
        if self.is_castle(m) {
            let (rf, rt) = if to > from { (from + 3, from + 1) } else { (from - 4, from - 1) };
            b.sq[rt] = b.sq[rf]; b.sq[rf] = 0;
        }
        b.sq[to] = if m.promo != 0 { m.promo * p.signum() } else { p };
        b.sq[from] = 0;
        b.ep = if p.abs() == P && (from as i32 - to as i32).abs() == 16 { ((from + to) / 2) as i8 } else { -1 };
        for (s, bit) in [(4usize, 3u8), (7, 1), (0, 2), (60, 12), (63, 4), (56, 8)] { if from == s || to == s { b.castle &= !bit; } }
        b.white = !self.white;
        b
    }

    pub fn legal(&self) -> Vec<Move> {
        let mut all = Vec::with_capacity(48);
        self.pseudo(&mut all);
        all.retain(|&m| { let n = self.play(m); !n.attacked(n.king(self.white), n.white) });
        all
    }

    /// Material (in pawns) the side that just occupied `s` stands to lose if the opponent (to move) exchanges there.
    pub fn exchange(&self, s: usize) -> i32 {
        let Some(a) = self.attacker(s, self.white) else { return 0 };
        let target = VAL[self.sq[s].unsigned_abs() as usize];
        if self.sq[a].abs() == K && self.attacked(s, !self.white) { return 0; }
        let mut n = *self;
        n.sq[s] = n.sq[a]; n.sq[a] = 0; n.white = !n.white;
        (target - n.exchange(s)).max(0)
    }
    /// Static exchange evaluation of a move, in pawns.
    pub fn see(&self, m: Move) -> i32 {
        let gain = if self.is_ep(m) { 1 } else { VAL[self.sq[m.to as usize].unsigned_abs() as usize] };
        gain - self.play(m).exchange(m.to as usize)
    }
}

pub fn perft(b: &Board, d: u32) -> u64 {
    if d == 0 { return 1; }
    let ms = b.legal();
    if d == 1 { return ms.len() as u64; }
    ms.iter().map(|&m| perft(&b.play(m), d - 1)).sum()
}

#[cfg(test)]
mod tests {
    use super::*;
    fn run(fen: &str, d: u32) -> u64 { perft(&Board::from_fen(fen).unwrap(), d) }
    #[test] fn perft_start() { assert_eq!(run("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", 5), 4865609); }
    #[test] fn perft_kiwipete() { assert_eq!(run("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1", 4), 4085603); }
    #[test] fn perft_endgame() { assert_eq!(run("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 5), 674624); }
    #[test] fn perft_promotions() { assert_eq!(run("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1", 4), 422333); }
    #[test] fn perft_talkchess() { assert_eq!(run("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8", 4), 2103487); }
    #[test] fn see_free_piece_and_defended_pawn() {
        let b = Board::from_fen("4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1").unwrap();
        assert_eq!(b.see(Move { from: 3, to: 35, promo: 0 }), 3);
        let b = Board::from_fen("4k3/8/4p3/3p4/8/8/8/3RK3 w - - 0 1").unwrap();
        assert_eq!(b.see(Move { from: 3, to: 35, promo: 0 }), -4);
    }
}
