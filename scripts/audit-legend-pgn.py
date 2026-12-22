"""Offline provenance audit only. Uses isolated chess 1.11.2, never packaged with the app."""
import collections, hashlib, io, json, logging, re, subprocess
from pathlib import Path
import chess.pgn

logging.getLogger('chess.pgn').setLevel(logging.CRITICAL)
players={'Anand':'V','Anderssen':'A','Capablanca':'J','Carlsen':'M','Fischer':'R',
         'Karpov':'A','Kasparov':'G','Marshall':'F','Morphy':'P','Nakamura':'H','PolgarJ':'J','Tal':'M'}
digest=lambda data:hashlib.sha256(data).hexdigest()
out=dict(commit=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
         parser=chess.__version__,usage='audit only, no training or redistribution',
         policy='Mainline only. Candidate identity by surname + initial, pending manual validation. Group exact first 8 plies by SHA256 mod 5 for prospective holdout. No split exported.',
         files=[])
all_games=set()
for name,initial in players.items():
    file=Path(name+'.pgn')
    raw=file.read_bytes()
    try: text=raw.decode('utf-8-sig')
    except UnicodeDecodeError: text=raw.decode('latin1')
    candidates=re.compile('^'+name.removesuffix('J')+r',\s*'+initial,re.I)
    seen=set()
    counts=collections.Counter()
    years=[]
    for record in re.split(r'(?m)(?=^\[Event ")',text):
        if not record.strip(): continue
        counts['records']+=1
        try:
            g=chess.pgn.read_game(io.StringIO(record))
            mv=list(g.mainline_moves())
            if g.errors or not mv:raise ValueError()
        except Exception:
            counts['invalid_or_empty']+=1
            continue
        counts['parsed']+=1
        sides=[s for s in ('White','Black') if candidates.match(g.headers.get(s,''))]
        if len(sides)!=1:
            counts['unresolved']+=1
            continue
        key=digest((g.board().fen()+' '+' '.join(m.uci() for m in mv)).encode())
        if key in seen:
            counts['duplicate_line']+=1
            continue
        seen.add(key)
        counts['also_in_prior_files']+=int(key in all_games)
        all_games.add(key)
        counts[sides[0]]+=1
        result=g.headers.get('Result')
        counts[result if result in ('1-0','0-1','1/2-1/2') else 'other']+=1
        year=g.headers.get('Date','')[:4]
        if year.isdigit():years.append(int(year))
        else:counts['unknown_year']+=1
        if len(mv)<8:
            counts['short_excluded']+=1
            continue
        prefix=' '.join(m.uci() for m in mv[:8])
        counts['candidate_train' if int(digest(prefix.encode()),16)%5 else 'candidate_holdout']+=1
    out['files'].append(dict(path=str(file),source='repository only',license='unverified',sha256=digest(raw),
       years=[min(years),max(years)] if years else [],counts=counts))
    print(name,dict(counts),flush=True)
Path('docs/evidence/legend-audit.json').write_text(json.dumps(out,indent=2)+'\n')
