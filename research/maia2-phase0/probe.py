"""Offline-only, bounded research probe. Requires official maia2 v0.11.0."""
import argparse
import hashlib
import json
import math
import resource
import statistics
import time
from pathlib import Path

HASHES = {'rapid':'65aae8465eed5e65df66a24ea7370715579f9e5435098d06fe18bdb1e267e997', 'blitz':'5090d5d0d49dc29787c08d13febbed5b2da81a18c2ddcd8a90070cd3b43c44b2'}

def validate_distribution(probs, legal):
    # inference_each rounds every individual probability to four decimals.
    if set(probs) != legal or not all(math.isfinite(p) and 0 <= p <= 1 for p in probs.values()):
        raise ValueError('Invalid legal-move distribution')
    if abs(sum(probs.values()) - 1) > len(probs) * 0.00005 + 1e-7:
        raise ValueError('Distribution exceeds four-decimal rounding tolerance')

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', choices=HASHES, required=True)
    parser.add_argument('--weights-dir', type=Path, required=True)
    parser.add_argument('--pgn', type=Path, required=True)
    parser.add_argument('--positions', type=int, default=20, choices=range(2, 101))
    args = parser.parse_args()
    path = args.weights_dir / (args.model + '_model.pt')
    if not path.is_file():
        raise SystemExit('Missing checkpoint: ' + str(path))
    digest = hashlib.file_digest(path.open('rb'), 'sha256').hexdigest()
    if digest != HASHES[args.model]:
        raise SystemExit('Checkpoint SHA-256 mismatch; refusing to load')
    import chess
    import chess.pgn
    import torch
    from maia2 import model, inference
    torch.set_num_threads(1)
    start = time.perf_counter()
    net = model.from_pretrained(args.model, device='cpu', save_root=str(args.weights_dir))
    prepared = inference.prepare()
    init = time.perf_counter() - start
    latencies, hits, losses = [], [], []
    colors = {'white': 0, 'black': 0}
    with args.pgn.open(encoding='utf-8', errors='replace') as handle:
        while len(hits) < args.positions:
            game = chess.pgn.read_game(handle)
            if game is None:
                break
            board = game.board()
            for ply, move in enumerate(game.mainline_moves()):
                if ply >= 10 and len(hits) < args.positions:
                    start = time.perf_counter()
                    probs, _ = inference.inference_each(net, prepared, board.fen(), 1500, 1500)
                    elapsed = time.perf_counter() - start
                    legal = {m.uci() for m in board.legal_moves}
                    validate_distribution(probs, legal)
                    hits.append(max(probs, key=probs.get) == move.uci())
                    losses.append(-math.log(max(probs[move.uci()], 1e-12)))
                    latencies.append(elapsed)
                    colors['white' if board.turn else 'black'] += 1
                board.push(move)
                if len(hits) >= args.positions:
                    break
    if not hits or not all(colors.values()):
        raise SystemExit('Insufficient valid positions of both colors')
    print(json.dumps({'model': args.model, 'sha256':digest, 'positions':len(hits), 'colors':colors, 'fixed_elo':1500, 'initialization_seconds':init, 'first_inference_seconds':latencies[0], 'subsequent_median_seconds':statistics.median(latencies[1:]), 'top1_hits':sum(hits), 'mean_negative_log_likelihood':statistics.mean(losses), 'peak_rss_kib':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}, indent=2))

if __name__ == '__main__':
    main()
