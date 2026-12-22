"""Offline cross-check against chess 1.11.2 legal moves. No source data or network."""
from pathlib import Path
from hashlib import sha256
import chess
from collections import Counter

def positions():
    for i in range(64**3):
        a, p, b = i>>12, (i>>6)&63, i&63
        if a!=p and p!=b and chess.square_distance(a,b)>1:
            yield i,a,p,b

for piece in ('q','r'):
    data=Path('public/data/mate-'+piece+'.bin').read_bytes()
    assert len(data)==64**3
    board=chess.Board(None)
    unit=chess.Piece.from_symbol(piece.upper())
    wk=chess.Piece.from_symbol('K')
    bk=chess.Piece.from_symbol('k')
    defender=[6]*len(data)
    def set_board(a,p,b,color):
        board.clear_board()
        board.set_piece_at(a,wk)
        board.set_piece_at(p,unit)
        board.set_piece_at(b,bk)
        board.turn=color
    for i,a,p,b in positions():
        set_board(a,p,b,chess.BLACK)
        options=[6 if m.to_square==p else data[i-b+m.to_square] or 6 for m in board.legal_moves]
        defender[i]=max(options) if options else 0 if board.is_check() else 6
    verified=0
    for i,a,p,b in positions():
        set_board(a,p,b,chess.WHITE)
        if not board.is_valid():
            assert data[i]==0
            continue
        fastest=min((defender[(m.to_square<<12)|(p<<6)|b] if m.from_square==a else
                     defender[(a<<12)|(m.to_square<<6)|b] for m in board.legal_moves),default=6)
        assert data[i]==(fastest+1 if fastest<5 else 0),(board.fen(),fastest,data[i])
        verified+=1
    print(piece,verified,Counter(data),sha256(data).hexdigest(),flush=True)
