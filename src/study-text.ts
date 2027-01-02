// Original Hebrew study copy. MIT. Resolve stable identifiers independently of display order.
const families: Record<string,string> = {
  "alien": "גמביט אליין",
  "bdg": "גמביט בלקמר־דימר",
  "benoni": "הגנת בנוני",
  "oldbenoni": "גמביט בנוני",
  "budapest": "גמביט בודפשט",
  "carokann": "הגנת קארו־קאן",
  "french": "ההגנה הצרפתית",
  "italian": "הפתיחה האיטלקית",
  "jobava": "שיטת לונדון של ג׳ובאבה",
  "qg": "גמביט המלכה",
  "ruylopez": "הפתיחה הספרדית · רוי לופס",
  "scotchgambit": "הגמביט הסקוטי",
  "sicilian": "ההגנה הסיציליאנית",
  "viennagambit": "גמביט וינה",
  "irregular-openings": "פתיחות לא שגרתיות",
  "king-s-gambit": "גמביט המלך",
  "vienna-game": "פתיחת וינה",
  "bishop-s-opening": "פתיחת הרץ",
  "center-game": "משחק המרכז",
  "ponziani-opening": "פתיחת פונציאני",
  "latvian-gambit": "הגמביט הלטבי",
  "elephant-gambit": "גמביט הפיל",
  "damiano-defense": "הגנת דמיאנו",
  "petrov-defense": "הגנת פטרוב",
  "philidor-defense": "הגנת פילידור",
  "scotch-game": "הפתיחה הסקוטית",
  "three-knights-game": "משחק שלושת הפרשים",
  "four-knights-game": "משחק ארבעת הפרשים",
  "scandinavian-defense": "ההגנה הסקנדינבית",
  "pirc-defense": "הגנת פירץ",
  "modern-defense": "ההגנה המודרנית",
  "alekhine-defense": "הגנת אלכין",
  "nimzowitsch-defense": "הגנת נימצוביץ׳",
  "owen-s-defense": "הגנת אוון",
  "st-george-defense": "הגנת סנט ג׳ורג׳",
  "queen-s-gambit-accepted": "גמביט המלכה הנענה",
  "queen-s-gambit-declined": "גמביט המלכה הנדחה",
  "semi-slav-defense": "ההגנה הסלאבית למחצה",
  "slav-defense": "ההגנה הסלאבית",
  "albin-counter-gambit": "גמביט הנגד של אלבין",
  "chigorin-defense": "הגנת צ׳יגורין",
  "baltic-defense": "ההגנה הבלטית",
  "london-system": "שיטת לונדון",
  "colle-system": "שיטת קולה",
  "torre-attack": "התקפת טורה",
  "trompowsky-attack": "התקפת טרומפובסקי",
  "richter-veresov-attack": "התקפת ריכטר־ורסוב",
  "stonewall-attack": "התקפת חומת האבן",
  "englund-gambit": "גמביט אנגלונד",
  "nimzo-indian-defense": "ההגנה הנימצו־הודית",
  "queen-s-indian-defense": "ההגנה ההודית של המלכה",
  "bogo-indian-defense": "ההגנה הבוגו־הודית",
  "catalan-opening": "הפתיחה הקטלאנית",
  "king-s-indian-defense": "ההגנה ההודית של המלך",
  "grunfeld-defense": "הגנת גרינפלד",
  "benko-gambit": "גמביט בנקו",
  "old-indian-defense": "ההגנה ההודית הישנה",
  "dutch-defense": "ההגנה ההולנדית",
  "old-benoni-defense": "הגנת בנוני הישנה",
  "english-opening": "הפתיחה האנגלית",
  "reti-opening": "פתיחת רטי",
  "bird-s-opening": "פתיחת בירד",
  "nimzo-larsen-attack": "התקפת נימצו־לארסן",
  "van-geet-opening": "פתיחת ואן חיט",
  "danish-gambit": "הגמביט הדני",
  "goring-gambit": "גמביט גרינג",
  "lion-defense": "הגנת האריה",
  "rat-defense": "הגנת העכברוש",
  "borg-defense": "הגנת בורג",
  "barnes-opening": "פתיחת בארנס",
  "zukertort-opening": "פתיחת צוקרטורט",
  "king-s-indian-attack": "ההתקפה ההודית של המלך",
  "pterodactyl-defense": "הגנת הפטרודקטיל",
  "english-defense": "ההגנה האנגלית",
  "black-knights-tango": "טנגו הפרשים השחורים",
  "scholar-s-mate-defense": "הגנה מפני מט סנדלרים",
  "hedgehog-system": "שיטת הקיפוד"
};

export function familyName(op:any): string {
  return Object.hasOwnProperty.call(families,op?.id) ? families[op.id] : op?.studyNameHe || 'לימוד פתיחות';
}

const terms: Record<string,string> = {
  'dragon variation yugoslav rook lift':'דרקון · הפעלת הצריח',
  'dragon variation yugoslav king shelter':'דרקון · מחסה למלך',
  'dragon variation yugoslav central exchange':'דרקון · חילופים במרכז',
  'dragon variation yugoslav queen tempo':'דרקון · איום על המלכה',
  'dragon variation classical open file':'דרקון קלאסי · הטור הפתוח למחצה',
  'dragon variation classical bishop chase':'דרקון קלאסי · איום על הרץ',
  'dragon variation classical centre':'דרקון קלאסי · תמיכה במרכז',
  'dragon variation levenfish pawn wedge':'לבנפיש · טריז רגלים',
  'dragon variation levenfish pin':'לבנפיש · ריתוק',
  'dragon variation levenfish development':'לבנפיש · פיתוח הכלים',
  'dragon variation fianchetto file':'דרקון · פיאנקטו ולחץ בטור',
  'dragon variation fianchetto knight trade':'דרקון · פיאנקטו וחילופי פרשים',
  'dragon variation':'דרקון', 'hyperaccelerated dragon':'דרקון מואץ במיוחד', 'accelerated dragon':'דרקון מואץ',
  'yugoslav attack':'ההתקפה היוגוסלבית', 'english attack':'ההתקפה האנגלית', 'poisoned pawn':'הרגלי המורעל',
  'two knights':'שני הפרשים', 'four knights':'ארבעת הפרשים', 'four pawns':'ארבעת הרגלים',
  'giuoco piano':'ג׳וקו פיאנו', 'giuoco pianissimo':'ג׳וקו פיאניסימו', 'grand prix':'גרנד פרי',
  'smith morra':'גמביט סמית־מורה', 'max lange':'מקס לאנגה', 'main line':'הקו הראשי',
  'open sicilian':'הסיציליאנית הפתוחה', 'closed sicilian':'הסיציליאנית הסגורה',
  'kingside fianchetto':'פיאנקטו באגף המלך', 'minority attack':'התקפת מיעוט',
  'wayward queen':'יציאה מוקדמת של המלכה', 'qgd':'גמביט המלכה הנדחה', 'qga':'גמביט המלכה הנענה',
  'najdorf':'ניידורף', 'dragon':'דרקון', 'levenfish':'לבנפיש', 'yugoslav':'יוגוסלבית',
  'classical':'ההסתעפות הקלאסית', 'fianchetto':'פיאנקטו', 'accepted':'קבלת הגמביט',
  'declined':'דחיית הגמביט', 'exchange':'חילופים', 'advance':'התקדמות הרגלי', 'closed':'הקו הסגור',
  'open':'הקו הפתוח','modern':'הקו המודרני','orthodox':'הקו האורתודוקסי','symmetrical':'הקו הסימטרי',
  'berlin':'ברלין','tarrasch':'טאראש','winawer':'וינאבר','alapin':'אלאפין','marshall':'מרשל',
  'rubinstein':'רובינשטיין','panov':'פאנוב','steinitz':'שטייניץ','evans':'גמביט אוונס',
  'scheveningen':'שבנינגן','taimanov':'טיימנוב','paulsen':'פאולסן','botvinnik':'בוטביניק',
  'smyslov':'סמיסלוב','kan':'קאן','alekhine':'אלכין','scotch':'סקוטית','schliemann':'שלימן',
  'dutch':'הולנדית','richter':'ריכטר','slav':'סלאבית','spanish':'ספרדית','austrian':'אוסטרית',
  'vienna':'וינה','tartakower':'טרטקובר','nimzowitsch':'נימצוביץ׳','meran':'מראן','breyer':'ברייר',
  'philidor':'פילידור','morphy':'מורפי','sveshnikov':'סוושניקוב','moscow':'מוסקבה','averbakh':'אברבך',
  'stonewall':'חומת האבן','czech':'צ׳כית','benko':'בנקו','chigorin':'צ׳יגורין','rossolimo':'רוסולימו',
  'jobava':'ג׳ובאבה','karpov':'קרפוב','albin':'אלבין','english':'אנגלית','rauzer':'ראוזר',
  'grunfeld':'גרינפלד','petrosian':'פטרוסיאן','larsen':'לארסן','fantasy':'פנטזיה','spassky':'ספסקי',
  'bird':'בירד','zukertort':'צוקרטורט','schlechter':'שלכטר','sicilian':'סיציליאנית','lasker':'לסקר',
  'stafford':'סטאפורד','janowski':'ינובסקי','euwe':'אויבה','french':'צרפתית','keres':'קרס',
  'italian':'איטלקית','zaitsev':'זייצב','cochrane':'קוקרן','anderssen':'אנדרסן','falkbeer':'פאלקבר',
  'hanham':'הנהאם','portuguese':'פורטוגלית','veresov':'ורסוב','leningrad':'לנינגרד','benoni':'בנוני',
  'traxler':'טרקסלר','grob':'גרוב','teichmann':'טייכמן','adler':'אדלר','legal trap':'מלכודת לגאל',
  'trap':'מלכודת','counterattack':'התקפת נגד','countergambit':'גמביט נגדי','gambit':'גמביט',
  'main':'הקו הראשי','quiet':'הקו השקט','standard':'המערך הרגיל'
};
const pieces:Record<string,string> = {p:'רגלי',n:'פרש',b:'רץ',r:'צריח',q:'מלכה',k:'מלך'};
const sans = (line:any):string[] => (line?.moves || []).map((m:any)=>Array.isArray(m)?m[0]:m);
function moveLabel(san:string):string {
  if(/^O-O/.test(san)) return san.startsWith('O-O-O')?'הצרחה ארוכה':'הצרחה קצרה';
  const match=/^([KQRBN])?.*?([a-h])([1-8])/.exec(san);
  if(!match) return 'בחירת מסע';
  const name=pieces[match[1]?.toLowerCase() || 'p'];
  return name+(san.includes('x')?(name==='מלכה'?' לוכדת ב־':' לוכד ב־'):' ל־')+'אבגדהוזח'['abcdefgh'.indexOf(match[2])]+match[3];
}
function baseName(op:any,line:any):string {
  const text=String(line.studySource==='eco' ? line.name.split(':').slice(1).join(' ') : line.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const labels:string[]=[];
  let rest=' '+text+' ';
  for(const key in terms){
    if(!rest.includes(' '+key+' ')) continue;
    labels.push(terms[key]);
    rest=rest.replace(' '+key+' ',' ');
    if(labels.length===2) break;
  }
  const moves=sans(line);
  const last=moves[moves.length-1]||'';
  const side=moves.length%2?'לבן':'שחור';
  if(line.studySource==='practice') return 'תרגיל · '+moveLabel(last);
  if(line.studySource==='trap' && line.studyNameHe) return line.studyNameHe;
  if(line.name===op.name)return 'עמדת היסוד';
  const head=labels.filter((word,i)=>!labels.some((other,j)=>i!==j&&other.length>word.length&&other.includes(word))).join(' · ');
  if(head && (line.studySource==='eco'||head==='ניידורף'||head==='דרקון')) return head+' · '+moveLabel(last);
  if(head && !['גמביט','מלכודת','התקפת נגד','הקו הראשי'].includes(head))return head;
  return (head?head+' · ':'')+side+' · '+moveLabel(last);
}
const cache=new WeakMap<object,Map<string,string>>();
export function variantName(op:any,line:any):string {
  if(!op || !line) return 'בחירת הסתעפות';
  if(!cache.has(op)){
    const names=new Map<string,string>(),counts=new Map<string,number>();
    for(const l of op.lines||[]){
      const base=baseName(op,l),n=(counts.get(base)||0)+1;
      counts.set(base,n);
      names.set(l.id,n===1?base:base+' · מסלול '+n);
    }
    cache.set(op,names);
  }
  return cache.get(op)?.get(line.id)||baseName(op,line);
}

export function idea(op:any,line:any):string {
  const moves=sans(line);
  const last=moves[moves.length-1]||'';
  const side=moves.length%2?'הלבן':'השחור';
  if(op.id==='italian' && line.id==='italian-game')return 'הרץ הלבן מכוון אל הרגלי שמוגן רק בידי המלך השחור.';
  if(last.includes('#')) return 'בדקו מדוע אין למלך דרך להיחלץ מהשח.';
  if(last.includes('+')) return 'בדקו אילו אפשרויות הגנה נשארו ליריב אחרי השח של '+side+'.';
  if(last.startsWith('O-O')) return 'אחרי ההצרחה של '+side+' בדקו באיזה אגף כדאי לפתוח טורים.';
  if(last.includes('x')) return 'אחרי הלכידה של '+side+' בדקו מי שולט במשבצת החילופים.';
  if(/dragon/i.test(line?.name||line?.id||'') && op?.id==='sicilian') return 'עקבו אחרי האלכסון הארוך של הרץ השחור ובדקו מה חוסם אותו.';
  if(/najdorf/i.test(line?.name||line?.id||'')) return 'בדקו מתי השחור יכול להרחיב את השליטה באגף המלכה בלי לוותר על המרכז.';
  if(/^[de]/.test(last)) return 'בדקו איך דחיפת הרגלי של '+side+' משנה את השליטה במרכז.';
  if(/^[abc]/.test(last)) return 'אילו משבצות באגף המלכה קיבלו הגנה בזכות קידום הרגלי של '+side+'?';
  if(/^[fgh]/.test(last)) return 'איזו משבצת באגף המלך עלולה להיחלש אחרי קידום הרגלי של '+side+'?';
  if(last.startsWith('N')) return 'עקבו אחרי הפרש של '+side+' ובדקו על אילו משבצות הוא שולט.';
  if(last.startsWith('B')) return 'בדקו מה יקרה אם ייפתח האלכסון של הרץ של '+side+'.';
  if(last.startsWith('R')) return 'בדקו מה חוסם את הצריח של '+side+' לאורך הטור.';
  if(last.startsWith('Q')) return 'האם אפשר לתקוף את המלכה של '+side+' תוך כדי פיתוח כלי?';
  return 'בדקו מי יכול לפתוח את המרכז בלי לסכן את המלך שלו.';
}

function inspect(Chess:any,fen:string,uci:string) {
  if(typeof Chess!=='function' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
  try {
    const board=new Chess(fen);
    const move=board.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
    if(!move || !pieces[move.piece]) return null;
    return move;
  } catch { return null; }
}
export function cue(Chess:any,fen:string,uci:string):string {
  const m=inspect(Chess,fen,uci);
  if(!m) return 'מה השתנה בעמדה אחרי המסע האחרון?';
  if(fen.split(' ')[0]==='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR' && uci==='e2e4')return 'תפסו מקום במרכז ופתחו אלכסון לרץ ולמלכה.';
  if(uci==='g1f3' && fen.includes('4p3/4P3'))return 'תקפו את הרגלי שבמרכז תוך פיתוח כלי.';
  if(uci==='f1c4' && fen.startsWith('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R'))return 'כוונו אל הרגלי שמוגן רק בידי המלך השחור.';
  if(m.san.includes('#')) return 'חפשו דרך לסגור את כל נתיבי המילוט של המלך.';
  if(m.san.includes('+')) return 'איך אפשר לחייב את היריב להגיב מיד לאיום על המלך?';
  if(m.san.startsWith('O-O')) return 'איך אפשר לשפר את בטיחות המלך ולהפעיל כלי נוסף יחד?';
  if(m.promotion) return 'מה יקרה אם הרגלי יגיע לשורה האחרונה?';
  if(m.captured) return 'בדקו מי יוכל להשיב בלכידה ומה יישאר ללא הגנה.';
  if(m.piece==='p') return 'איזו דחיפה תשנה את השליטה במשבצות הסמוכות?';
  if(m.piece==='k') return 'איפה אפשר למצוא מחסה טוב יותר מפני איומים?';
  if(/[18]/.test(m.from[1]) && /[nb]/.test(m.piece)) return 'איזה כלי עדיין ממתין בשורה האחורית ויכול להצטרף למשחק?';
  if('de'.includes(m.to[0]) && '45'.includes(m.to[1])) return 'איך אפשר להתבסס במרכז בלי לאבד זמן?';
  return 'איזו עמדה חדשה תאפשר לכלי פעיל להשפיע על יותר משבצות?';
}
export function pieceCue(Chess:any,fen:string,uci:string):string {
  const m=inspect(Chess,fen,uci);
  if(!m) return 'בדקו אילו כלים יכולים להגיב לאיום.';
  return 'התמקדו ב'+pieces[m.piece]+' של '+(m.color==='w'?'הלבן':'השחור')+'.';
}
