/** Original, rules-checked concept cards. Keep this separate so saved idea indexes stay stable. */
export const ideaConceptNames = [
  ['איום','Threat'], ['כלי לא מוגן','Loose piece'], ['מניעה','Prophylaxis'], ['פריצת רגלים','Pawn break'],
  ['מזלג','Fork'], ['ריתוק','Pin'], ['התקפה נגלית','Discovered attack'], ['הסטה','Deflection'],
  ['הקרבה','Sacrifice'], ['חולשה מבנית','Structural weakness'], ['תוכנית','Strategy'],
] as const;
function card(board:string,concept:number,target:string,he:string,en:string,reason:string,why:string,path:string){
  return {fen:board+' w - - 0 1',concept,type:concept,targets:[target],cue:[he,en],why:[reason,why],line:path.split(' ')};
}
export const extraIdeas=[
 card('3r4/4k3/8/N7/8/8/8/4K3',4,'c6','לאן יקפוץ הפרש כדי לתקוף שתי מטרות?','Where can the knight attack two targets?',
 'מ־c6 הפרש תוקף את המלך ואת הצריח יחד.','On c6 the knight attacks the king and rook together.','a5c6 e7f6 c6d8'),
 card('4k3/8/2n5/8/2B5/8/8/K7',5,'b5','לאן יגיע הרץ כדי לשתק את הפרש?','Where can the bishop immobilise the knight?',
 'מ־b5 הרץ מכוון אל המלך דרך הפרש ב־c6.','From b5 the bishop points through the knight at the king.','c4b5 e8f7 b5c6'),
 card('q4k2/8/8/B7/8/8/8/R3K3',6,'a5','איזה כלי צריך לזוז כדי לחשוף את המלכה להתקפה?','Which piece should move to expose the queen to attack?',
 'כשהרץ נותן שח מ־b4 הוא פותח לצריח את הטור אל המלכה.','The bishop checks from b4 and opens the rook’s file towards the queen.','a5b4 f8g8 a1a8'),
 card('3r2k1/5ppp/8/3q4/2B5/8/8/4R1K1',7,'d8','איזה מגן של המלכה אפשר לאלץ לזוז בשח?','Which defender of the queen can a check force away?',
 'השח ב־e8 מסיט את הצריח מהטור שבו הוא מגן על המלכה.','The check on e8 draws the rook away from the file where it guards the queen.','e1e8 d8e8 c4d5'),
 card('5r1k/6pp/4Q2N/8/8/8/8/4K3',8,'g8','לאן תעבור המלכה כדי לאלץ את הצריח לחסום את המלך?','Where can the queen force the rook to trap its own king?',
 'המלכה נמסרת ב־g8 כדי שהפרש יוכל לתת מט חנק.','Giving up the queen on g8 allows the knight to deliver smothered mate.','e6g8 f8g8 h6f7'),
 card('3r2k1/pp3ppp/8/3p4/8/8/PP3PPP/3R2K1',9,'d5','איזה רגלי שחור לא יוכל לקבל תמיכה מרגלי סמוך?','Which black pawn can never be supported by a neighbouring pawn?',
 'אין לשחור רגלים בטורים c ו־e שיגנו על הרגלי המבודד ב־d5.','Black has no c- or e-pawn to defend the isolated pawn on d5.','g1f1 g8f8 f1e2'),
 card('r5k1/5ppp/8/8/8/8/1R3PPP/6K1',2,'h3','לאן יקדם לבן את רגלי h כדי לפנות למלך משבצת מילוט אחת?','Where can the h-pawn advance one step to give the king room?',
 'הקידום ל־h3 מאפשר למלך לברוח ל־h2 אחרי שח בשורה הראשונה.','After h3 the king can escape to h2 against a back-rank check.','h2h3 a8a1 g1h2'),
 card('4k3/2p1p3/8/8/8/8/2P1P3/R5K1',10,'d1','באיזה טור בין הרגלים כדאי להציב את הצריח בשורה הראשונה?','Where on the first rank can the rook use the file between the pawns?',
 'הטור הפתוח d מספק לצריח דרך לשורה השביעית.','The open d-file gives the rook a route to the seventh rank.','a1d1 e8f7 d1d7'),
 card('4k3/8/8/3p4/8/2P5/8/4K3',3,'c4','לאן ידחוף לבן את הרגלי כדי לתקוף את המרכז?','Where can White push the pawn to attack the centre?',
 'ב־c4 הרגלי יוצר מגע עם הרגלי השחור ב־d5.','On c4 the pawn challenges Black’s central pawn on d5.','c3c4 d5c4 e1d2'),
 card('6k1/8/8/8/8/2p5/2K5/8',1,'c3','איזה כלי אפשר לקחת מיד עם המלך?','Which piece can the king take now?',
 'הרגלי ב־c3 רחוק מהמלך השחור ואינו מוגן.','The pawn on c3 is unprotected and far from its king.','c2c3'),
 card('4k3/8/8/8/8/8/3p4/R5K1',0,'d1','באיזו משבצת שחור מאיים להכתיר?','On which square is Black threatening to promote?',
 'הצריח חוסם את משבצת ההכתרה ב־d1.','The rook blocks the promotion square on d1.','a1d1 e8f7 d1d2'),
 card('8/4k3/8/2r5/3P4/8/8/4K3',1,'c5','איזה כלי שחור הרגלי הלבן יכול ללכוד?','Which black piece can the white pawn capture?',
 'הצריח ב־c5 אינו מוגן מפני הלכידה של הרגלי.','The rook on c5 is undefended against the pawn capture.','d4c5 e7d7 e1d2'),
];
