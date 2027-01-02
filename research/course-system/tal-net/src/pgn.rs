//! Minimal PGN reader: headers, main line, SAN resolved against legal moves.
use crate::board::*;

pub struct Game { pub headers: Vec<(String, String)>, pub moves: Vec<Move>, pub complete: bool }
impl Game {
    pub fn header(&self, k: &str) -> &str { self.headers.iter().find(|h| h.0 == k).map(|h| h.1.as_str()).unwrap_or("") }
}

pub fn split(text: &str) -> Vec<&str> {
    let mut at: Vec<usize> = text.match_indices("[Event ").map(|m| m.0).filter(|&i| i == 0 || text.as_bytes()[i - 1] == b'\n').collect();
    at.push(text.len());
    at.windows(2).map(|w| &text[w[0]..w[1]]).collect()
}

fn tokens(body: &str) -> Vec<String> {
    let (mut out, mut cur, mut comment, mut line, mut depth) = (Vec::new(), String::new(), false, false, 0);
    for c in body.chars() {
        if line { if c == '\n' { line = false; } continue; }
        if comment { if c == '}' { comment = false; } continue; }
        match c {
            '{' => comment = true,
            ';' => line = true,
            '(' => depth += 1,
            ')' => depth -= 1,
            _ if depth > 0 => {}
            c if c.is_whitespace() || c == '.' => { if !cur.is_empty() { out.push(std::mem::take(&mut cur)); } }
            c => cur.push(c),
        }
    }
    if !cur.is_empty() { out.push(cur); }
    out
}

pub fn san(b: &Board, text: &str) -> Option<Move> {
    let t: String = text.chars().filter(|c| !"+#!?=x".contains(*c)).collect();
    let legal = b.legal();
    if t.starts_with("O-O") || t.starts_with("0-0") {
        let long = t.len() >= 5;
        return legal.into_iter().find(|&m| b.is_castle(m) && (m.to % 8 == 2) == long);
    }
    let mut s = t.as_bytes().to_vec();
    let piece = match s.first()? { b'N' => N, b'B' => B, b'R' => R, b'Q' => Q, b'K' => K, _ => P };
    if piece != P { s.remove(0); }
    let promo = match s.last()? { b'N' => N, b'B' => B, b'R' => R, b'Q' => Q, _ => 0 };
    if promo != 0 { s.pop(); }
    if s.len() < 2 { return None; }
    let to = parse_square(&s[s.len() - 2..])?;
    let hint = &s[..s.len() - 2];
    let found: Vec<Move> = legal.into_iter().filter(|m| {
        m.to == to && b.sq[m.from as usize].abs() == piece && m.promo == promo && hint.iter().all(|&h| {
            if h.is_ascii_lowercase() { m.from % 8 == h - b'a' } else { m.from / 8 == h.wrapping_sub(b'1') }
        })
    }).collect();
    if found.len() == 1 { Some(found[0]) } else { None }
}

pub fn parse(chunk: &str) -> Option<Game> {
    let mut headers = Vec::new();
    let mut body = String::new();
    for line in chunk.lines() {
        let l = line.trim();
        if l.starts_with('[') && l.ends_with(']') {
            if let Some((k, v)) = l[1..l.len() - 1].split_once(' ') { headers.push((k.to_string(), v.trim_matches('"').to_string())); }
        } else { body.push_str(line); body.push('\n'); }
    }
    if headers.iter().any(|h| h.0 == "FEN" || (h.0 == "Variant" && h.1 != "Standard")) { return None; }
    let mut g = Game { headers, moves: Vec::new(), complete: true };
    let mut b = Board::start();
    for tok in tokens(&body) {
        if matches!(tok.as_str(), "1-0" | "0-1" | "1/2-1/2" | "*") { break; }
        if tok.starts_with('$') || tok.chars().all(|c| c.is_ascii_digit() || c == '-') { continue; }
        match san(&b, &tok) { Some(m) => { g.moves.push(m); b = b.play(m); } None => { g.complete = false; break; } }
    }
    Some(g)
}

/// True when `surname` is one of the words of a player header ("Tal, Mihail", "Mikhail Tal").
pub fn is_player(name: &str, surname: &str) -> bool {
    name.split(|c: char| !c.is_alphanumeric()).any(|w| w.eq_ignore_ascii_case(surname))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn reads_comments_variations_castling_and_names() {
        let g = parse("[Event \"x\"]\n[White \"Tal, Mihail\"]\n\n1. e4 {c} e5 (1... c5 2. Nf3) 2. Nf3 $1 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 1-0\n").unwrap();
        assert!(g.complete); assert_eq!(g.moves.len(), 10); assert_eq!(g.moves[8].uci(), "e1g1");
        assert!(is_player(g.header("White"), "Tal")); assert!(!is_player("Talbot, John", "Tal"));
    }
}
