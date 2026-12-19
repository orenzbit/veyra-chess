// After a Chess DNA report is saved, start the personal-puzzle job too, so the player's own mistakes become
// puzzles without a second button on the puzzles page. Never throws: the DNA report is already saved.
export type DnaPuzzleOutcome = 'started' | 'waiting' | 'already_done' | 'already_running' | 'disabled' | 'daily_cap' | 'failed';
type FetchLike = (input: string, init?: any) => Promise<any>;

export async function startPuzzlesAfterDna(reportId: string, fetchImpl: FetchLike = (u, i) => fetch(u, i)): Promise<DnaPuzzleOutcome> {
  let res: any; let data: any = null;
  try {
    res = await fetchImpl('/api/puzzles?action=dna', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ source: 'dna-report', reportId }),
    });
    try { data = await res.json(); } catch { data = null; }
  } catch { return 'failed'; }
  if (res.status === 409) return 'already_running';
  if (res.status === 404 && data?.error === 'DISABLED') return 'disabled';
  if (res.status === 429) return 'daily_cap';
  const jobId = data?.ok && typeof data.jobId === 'string' ? data.jobId : '';
  if (res.status < 200 || res.status >= 300 || !jobId) return 'failed';
  if (data.status === 'waiting') return 'waiting';
  if (data.status === 'done') return 'already_done';
  if (data.status === 'running') return 'already_running';
  try {
    const bg = await fetchImpl('/api/puzzle-refill-background', {
      method: 'POST', credentials: 'same-origin', keepalive: true,
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jobId }),
    });
    return bg.status === 202 || bg.status === 200 ? 'started' : 'waiting';
  } catch { return 'waiting'; }
}

export function dnaPuzzleStatus(o: DnaPuzzleOutcome): string {
  switch (o) {
    case 'started': return ' משימת יצירת פאזלים מהדוח נשמרה והופעלה. התוצאות יוצגו לאחר אימות ושמירה באימון האישי.';
    case 'waiting': return ' דוח הפאזלים נשמר בתור בשרת. הוא יתחיל כשיתפנה מקום במכסת העיבוד.';
    case 'already_done': return ' הפאזלים מהדוח הזה כבר עובדו.';
    case 'already_running': return ' קיימת משימת פאזלים פעילה. בדף האימון האישי ניתן לבדוק את מצבה.';
    case 'daily_cap': return ' הגעת למכסת הניתוח או למגבלת הבקשות. יש לנסות שוב.';
    case 'disabled': return ' יצירת פאזלים אישיים אינה מופעלת לחשבון זה בשרת.';
    default: return ' לא הצלחתי להתחיל לבנות פאזלים מהטעויות שלך. אפשר ללחוץ "הרץ DNA על המשחקים שלי" בדף הפאזלים.';
  }
}
