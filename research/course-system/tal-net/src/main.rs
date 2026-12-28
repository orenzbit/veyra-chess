use std::collections::HashSet;
use std::io::Write;
use std::time::Instant;
use talnet::{board::*, features::*, net::{self, *}, pgn};

/// Same rule as the live bot builder: every 10th game of the file is never trained on.
#[derive(Clone, Copy, PartialEq)]
enum Split { Train, Val, Test }
fn split_of(i: usize) -> Split { match i % 10 { 0 => Split::Test, 5 => Split::Val, _ => Split::Train } }

struct Pos { board: Board, last: Option<u8>, own_last: Option<u8>, played: usize, ply: usize, history: Vec<Move>, game: usize }

fn positions(path: &str, surname: &str) -> (Vec<(Split, Pos)>, usize, usize) {
    let text = String::from_utf8_lossy(&std::fs::read(path).expect("cannot read PGN")).into_owned();
    let (mut out, mut games, mut broken) = (Vec::new(), 0, 0);
    for (i, chunk) in pgn::split(&text).into_iter().enumerate() {
        let Some(g) = pgn::parse(chunk) else { continue };
        let (w, b) = (pgn::is_player(g.header("White"), surname), pgn::is_player(g.header("Black"), surname));
        if w == b { continue; }
        games += 1;
        if !g.complete { broken += 1; }
        let mut board = Board::start();
        for (ply, &m) in g.moves.iter().enumerate() {
            if board.white == w {
                let legal = board.legal();
                if legal.len() > 1 {
                    let played = legal.iter().position(|&x| x == m).unwrap();
                    out.push((split_of(i), Pos { board, last: ply.checked_sub(1).map(|p| g.moves[p].to), own_last: ply.checked_sub(2).map(|p| g.moves[p].to), played, ply, history: g.moves[..ply].to_vec(), game: i }));
                }
            }
            board = board.play(m);
        }
    }
    (out, games, broken)
}

fn sample(p: &Pos, mirror: bool) -> Sample {
    let legal = p.board.legal();
    let (x, moves) = extract(&p.board, p.last, p.own_last, &legal, mirror);
    Sample { x, moves, target: p.played }
}

fn samples(jobs: &[(&Pos, bool)], threads: usize) -> Vec<Sample> {
    std::thread::scope(|s| {
        jobs.chunks(jobs.len().div_ceil(threads).max(1)).map(|c| s.spawn(move || c.iter().map(|j| sample(j.0, j.1)).collect::<Vec<_>>()))
            .collect::<Vec<_>>().into_iter().flat_map(|h| h.join().unwrap()).collect()
    })
}

fn rank_of(probs: &[f32], target: usize) -> usize { probs.iter().filter(|&&p| p > probs[target]).count() }

/// (top-1 %, top-3 %, mean loss) over samples.
fn measure(p: &[f32], set: &[&Sample], threads: usize) -> (f64, f64, f64) {
    if set.is_empty() { return (0.0, 0.0, 0.0); }
    let parts: Vec<(usize, usize, f64)> = std::thread::scope(|s| {
        set.chunks(set.len().div_ceil(threads)).map(|c| s.spawn(move || {
            c.iter().fold((0, 0, 0.0), |acc, x| {
                let pr = predict(p, &x.x, &x.moves);
                let r = rank_of(&pr, x.target);
                (acc.0 + (r == 0) as usize, acc.1 + (r < 3) as usize, acc.2 - (pr[x.target].max(1e-9) as f64).ln())
            })
        })).collect::<Vec<_>>().into_iter().map(|h| h.join().unwrap()).collect()
    });
    let n = set.len() as f64;
    let t = parts.iter().fold((0, 0, 0.0), |a, b| (a.0 + b.0, a.1 + b.1, a.2 + b.2));
    (100.0 * t.0 as f64 / n, 100.0 * t.1 as f64 / n, t.2 / n)
}

fn train(pgn_path: &str, surname: &str, out: &str, epochs: usize) {
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1);
    let (pos, games, broken) = positions(pgn_path, surname);
    let seen: HashSet<u64> = pos.iter().filter(|p| p.0 == Split::Train).map(|p| p.1.board.key()).collect();
    let mut train_set = Vec::new();
    let mut val = Vec::new();
    let started = Instant::now();
    let jobs: Vec<(&Pos, bool, bool)> = pos.iter().flat_map(|(split, p)| match split {
        Split::Train => if p.board.castle == 0 { vec![(p, false, true), (p, true, true)] } else { vec![(p, false, true)] },
        Split::Val if !seen.contains(&p.board.key()) => vec![(p, false, false)],
        _ => vec![],
    }).collect();
    for (s, is_train) in samples(&jobs.iter().map(|j| (j.0, j.1)).collect::<Vec<_>>(), threads).into_iter().zip(jobs.iter().map(|j| j.2)) {
        if is_train { train_set.push(s) } else { val.push(s) }
    }
    println!("prepared in {:.0}s", started.elapsed().as_secs_f32());
    println!("games {games} (cut short {broken}) | train samples {} | unseen validation {} | threads {threads}", train_set.len(), val.len());
    let val_ref: Vec<&Sample> = val.iter().collect();
    let mut p = init(20261228);
    let mut adam = Adam::new();
    let mut rng = Rng(12345);
    let mut order: Vec<usize> = (0..train_set.len()).collect();
    let env = |k: &str, d: f32| std::env::var(k).ok().and_then(|v| v.parse().ok()).unwrap_or(d);
    let (batch, drop, decay) = (256usize, env("DROP", 0.3), env("DECAY", 0.05));
    let mut grads = vec![vec![0f32; PARAMS]; threads];
    let (mut best, mut stale, mut lr) = (f64::MAX, 0, 1.5e-3f32);
    for epoch in 1..=epochs {
        let started = Instant::now();
        for i in (1..order.len()).rev() { let j = rng.below(i + 1); order.swap(i, j); }
        let mut total = 0f64;
        for ids in order.chunks(batch) {
            let size = ids.len().div_ceil(threads);
            let seeds: Vec<u64> = (0..threads).map(|_| rng.next() | 1).collect();
            let (p_ref, data) = (&p, &train_set);
            total += std::thread::scope(|s| {
                let mut hs = Vec::new();
                for ((part, g), seed) in ids.chunks(size).zip(grads.iter_mut()).zip(seeds) {
                    hs.push(s.spawn(move || { g.fill(0.0); let mut r = Rng(seed); part.iter().map(|&i| backward(p_ref, &data[i], g, &mut r, drop) as f64).sum::<f64>() }));
                }
                hs.into_iter().map(|h| h.join().unwrap()).sum::<f64>()
            });
            let used = ids.chunks(size).count();
            let (first, rest) = grads.split_at_mut(1);
            for g in rest.iter().take(used - 1) { for (a, b) in first[0].iter_mut().zip(g) { *a += b; } }
            adam.step(&mut p, &first[0], ids.len(), lr, decay);
        }
        let (t1, t3, loss) = measure(&p, &val_ref, threads);
        println!("epoch {epoch:3} | train loss {:.3} | val loss {loss:.3} top1 {t1:.2}% top3 {t3:.2}% | lr {lr:.5} | {:.0}s", total / train_set.len() as f64, started.elapsed().as_secs_f32());
        std::io::stdout().flush().unwrap();
        if loss < best - 0.002 { best = loss; stale = 0; std::fs::write(out, net::to_bytes(&p)).unwrap(); }
        else { stale += 1; lr *= 0.6; if stale >= 4 { break; } }
    }
    println!("best validation loss {best:.3} -> {out}");
}

fn load(path: &str) -> Vec<f32> { net::from_bytes(&std::fs::read(path).expect("cannot read net")).expect("bad net file") }

/// Unseen-game results, and the test positions as JSON lines so other bots can be measured on the same set.
fn eval(net_path: &str, pgn_path: &str, surname: &str, dump: Option<&str>) {
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1);
    let p = load(net_path);
    let (pos, _, _) = positions(pgn_path, surname);
    let seen: HashSet<u64> = pos.iter().filter(|p| p.0 == Split::Train).map(|p| p.1.board.key()).collect();
    let jobs: Vec<(&Pos, bool)> = pos.iter().filter(|p| p.0 == Split::Test).map(|p| (&p.1, false)).collect();
    let test: Vec<(&Pos, Sample)> = jobs.iter().map(|j| j.0).zip(samples(&jobs, threads)).collect();
    let show = |name: &str, keep: &dyn Fn(&Pos) -> bool| {
        let set: Vec<&Sample> = test.iter().filter(|t| keep(t.0)).map(|t| &t.1).collect();
        let (a, b, _) = measure(&p, &set, threads);
        println!("{name:24} n={:5}  top1 {a:5.2}%  top3 {b:5.2}%", set.len());
    };
    show("all test positions", &|_| true);
    show("unseen only", &|q| !seen.contains(&q.board.key()));
    show("unseen, moves 1-12", &|q| !seen.contains(&q.board.key()) && q.ply < 24);
    show("unseen, moves 13-30", &|q| !seen.contains(&q.board.key()) && (24..60).contains(&q.ply));
    show("unseen, move 31+", &|q| !seen.contains(&q.board.key()) && q.ply >= 60);
    if let Some(path) = dump {
        let mut f = std::io::BufWriter::new(std::fs::File::create(path).unwrap());
        for (q, s) in &test {
            let pr = predict(&p, &s.x, &s.moves);
            let best = (0..pr.len()).max_by(|&a, &b| pr[a].total_cmp(&pr[b])).unwrap();
            let legal = q.board.legal();
            let hist: Vec<String> = q.history.iter().map(|m| format!("\"{}\"", m.uci())).collect();
            writeln!(f, "{{\"game\":{},\"ply\":{},\"fen\":\"{}\",\"played\":\"{}\",\"net\":\"{}\",\"seen\":{},\"history\":[{}]}}", q.game, q.ply, q.board.fen(), legal[q.played].uci(), legal[best].uci(), seen.contains(&q.board.key()), hist.join(",")).unwrap();
        }
    }
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    match a.first().map(String::as_str) {
        Some("train") if a.len() >= 4 => train(&a[1], &a[2], &a[3], a.get(4).and_then(|x| x.parse().ok()).unwrap_or(30)),
        Some("eval") if a.len() >= 4 => eval(&a[1], &a[2], &a[3], a.get(4).map(String::as_str)),
        _ => eprintln!("usage: talnet train <pgn> <surname> <out.bin> [epochs] | eval <net.bin> <pgn> <surname> [dump.jsonl]"),
    }
}
