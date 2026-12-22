"""Read Ethan Mai's CSV archive as data only. Requires chess 1.11.2.
Usage: python scripts/move-sample.py archive.zip sample.json audit.json
"""
from collections import Counter, defaultdict
from pathlib import Path
import hashlib, json, sys, zipfile
import chess

ARCHIVE='3328542bf79be8aedc4766e498e8aae60bd30fc50f1a7b4cae61d348fb313aaf'
HEADER=','.join([prefix+sq for prefix in ('','from_','to_') for sq in chess.SQUARE_NAMES]+['good_move']).encode()

def decode(bits):
    if len(bits)!=64 or bits.count(b'1.0')!=1 or bits.count(b'0.0')!=63:raise ValueError('encoding')
    return bits.index(b'1.0')

def board_of(cells):
    if len(cells)!=64:raise ValueError('placement')
    return {i:chess.Piece.from_symbol(s.decode()) for i,s in enumerate(cells) if s!=b'None'}

def transition(board,position):
    # One missing opposing ply. Castling and en passant keep the history of the real board.
    origins=sum(1<<s for s,p in board.piece_map().items() if p.color==board.turn and position.get(s)!=p)
    choices=[]
    for move in board.generate_legal_moves(from_mask=origins):
        board.push(move)
        if board.piece_map()==position:choices.append(move)
        board.pop()
    if len(choices)!=1:raise ValueError('missing or ambiguous reply')
    return choices[0]

def replay(rows):
    if next(rows,None)!=HEADER:raise ValueError('header')
    board=chess.Board()
    group=[]
    selected=0
    for line in rows:
        cells=line.split(b',')
        if len(cells)!=193 or cells[-1] not in (b'True',b'False'):raise ValueError('row')
        group.append((cells[:64],decode(cells[64:128]),decode(cells[128:192])))
        if cells[-1]!=b'True':continue
        placement,a,b=group[-1]
        if any(g[0]!=placement for g in group):raise ValueError('mixed group')
        observed=board_of(placement)
        if selected or observed!=board.piece_map():
            board.push(transition(board,observed))
        if not board.is_valid() or board.is_game_over():raise ValueError('not playable')
        legal=list(board.legal_moves)
        if Counter((m.from_square,m.to_square) for m in legal)!=Counter((x,y) for _,x,y in group):
            raise ValueError('legal set mismatch')
        matches=[m for m in legal if (m.from_square,m.to_square)==(a,b)]
        if len(matches)!=1:raise ValueError('ambiguous promotion')
        board.push(matches[0])
        selected+=1
        group=[]
    if group or not selected:raise ValueError('truncated')
    return tuple(m.uci() for m in board.move_stack),selected

def main(src,sample,audit):
    if hashlib.sha256(Path(src).read_bytes()).hexdigest()!=ARCHIVE:raise ValueError('unexpected archive')
    stats=Counter();errors=Counter();games=set();positions=defaultdict(Counter)
    with zipfile.ZipFile(src) as z:
        for f in sorted(z.namelist()):
            if not f.endswith('.csv'):continue
            rows=z.read(f).splitlines()
            stats['csv']+=1
            stats['candidateRows']+=len(rows)-1
            try:moves,selected=replay(iter(rows))
            except (ValueError,KeyError) as e:
                errors[str(e)]+=1
                continue
            if moves in games:
                stats['duplicates']+=1
                continue
            games.add(moves)
            stats['unique']+=1
            stats['recorded']+=selected
            stats['inferred']+=len(moves)-selected
            c=chess.Board();seen=set()
            for u in moves:
                key=' '.join(c.fen(en_passant='legal').split()[:4])
                m=c.parse_uci(u)
                if key not in seen:
                    positions[key][u]+=1
                    seen.add(key)
                c.push(m)
    eligible={k:v for k,v in positions.items() if sum(v.values())>=5}
    stats['eligible']=len(eligible)
    obj=dict(source='chess-games-dataset',archive=ARCHIVE,schema=1,games=len(games),positions=eligible)
    report=dict(archive=ARCHIVE,parser=chess.__version__,source=obj['source'],counts=stats,excluded=errors,
                sha256=None,scope='Decisive games only. Unique legal sequences. Each position counted once per game. No ratings or clocks.')
    Path(sample).write_text(json.dumps(obj,sort_keys=True,indent=1)+'\n')
    report['sha256']=hashlib.sha256(Path(sample).read_bytes()).hexdigest()
    Path(audit).write_text(json.dumps(report,sort_keys=True,indent=2)+'\n')
    print(report)
if __name__=='__main__':main(*sys.argv[1:])
