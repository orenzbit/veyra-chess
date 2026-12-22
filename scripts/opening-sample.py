"""Offline, read-only audit of the three supplied archives. Never execute SQL.
Usage: python scripts/opening-sample.py <attachments-dir> <audit.json> <local-sample.json>
Requires chess==1.11.2 for this offline tool only.
"""
import collections, hashlib, json, re, sys, zipfile
from pathlib import Path
import chess

def games(sql):
    table = sql.split("INSERT INTO Game (",1)[1].split(";",1)[0]
    lines = [s for s in table.splitlines() if s.startswith("(")]
    counts = collections.defaultdict(collections.Counter)
    seen, rejected, duplicate = set(), 0, 0
    for row in lines:
        fields = re.findall(r"'([^']*)'", row)
        try:
            san, = [field for field in fields if field.startswith("1. ")]
            board, history, positions = chess.Board(), [], {}
            for token in san.split():
                if re.fullmatch(r"[0-9]+\.",token): continue
                move = board.parse_san(token)
                if not move or board.san(move)!=token: raise ValueError
                if len(history)<40:
                    key = ' '.join(board.fen().split()[:4])
                    positions.setdefault(key,token)
                history.append(move.uci())
                board.push(move)
            if not history: raise ValueError
        except (ValueError,IndexError):
            rejected += 1
            continue
        moves = tuple(history)
        if moves in seen:
            duplicate += 1
            continue
        seen.add(moves)
        for pos,reply in positions.items():
            counts[pos][reply] += 1
    # Aggregate only. No names, source rows, results or individual game histories.
    sample = dict(schema=1, games=len(seen), positions={k:v for k,v in counts.items() if sum(v.values())>=5})
    return dict(rows=len(lines),unique=len(seen),invalid=rejected,duplicate=duplicate,eligible=len(sample['positions'])), sample

def main(folder,audit,dest):
    report = {}
    for name in ['ocgdb','chess-games-dataset','chess-game-db']:
        path, = Path(folder).rglob(name+'-main.zip')
        with zipfile.ZipFile(path) as z:
            if sum(f.file_size for f in z.infolist())>2_000_000_000: raise ValueError('oversized archive')
            row = report[name] = dict(archiveCommit=z.comment.decode(),sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                license=z.read(name+'-main/LICENSE').decode().splitlines()[:3])
            if name=='chess-game-db':
                sql=z.read(name+'-main/schema_mysql.sql').decode()
                row['replay'], sample = games(sql)
                sample['archive']=row['sha256']
                Path(dest).write_text(json.dumps(sample,sort_keys=True))
            if name=='chess-games-dataset':
                row['csvByFolder']=collections.Counter(n.split('/')[2] for n in z.namelist() if n.endswith('.csv'))
            if name=='ocgdb':
                row['fixtures']=[n for n in z.namelist() if n.endswith('.pgn')]
    Path(audit).write_text(json.dumps(report,indent=2)+'\n')
if __name__=='__main__': main(*sys.argv[1:])
