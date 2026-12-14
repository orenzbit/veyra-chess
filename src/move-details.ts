import { moveComparison } from './coach-explain.js';
import { hebrewWithMoves } from './coach-words-panel.js';
import { getLang } from './i18n.js';

const h = React.createElement;

export function MoveDetails({ fen, played, result, expanded = false }: any) {
  const [open, setOpen] = React.useState(expanded);
  const en = getLang() === 'en';
  const t = (he: string, eng: string) => en ? eng : he;
  const data = React.useMemo(() => open ? moveComparison((window as any).ChessLib.Chess, fen, played, result) : null,
    [open, fen, played, result]);
  const branch = (label: string, step: any, facts: string[]) => h('div', null,
    h('strong', null, label, ' ', h('bdi', { dir: 'ltr' }, step.san)),
    h('small', { dir: 'ltr' }, step.from + ' → ' + step.to),
    !en && facts.map((fact, i) => h('p', { key: i }, hebrewWithMoves(fact))));
  return h('details', { className: 'move-details', open, onToggle: e => setOpen(e.currentTarget.open) },
    h('summary', null, t('ניתוח לעומק של המהלך', 'Move breakdown')),
    open && !data && h('p', null, t('אין מספיק נתונים להשוואה.', 'Insufficient analysis for comparison.')),
    data && h('div', null,
      branch(data.same ? t('שוחק לפי המלצת המנוע', 'Engine choice played') : t('במשחק', 'Played'), data.actual, data.same ? data.reasons : []),
      data.chances && h('p', null, t('הערכת המנוע לצד ששיחק, לפני ואחרי ', 'Engine estimate for the mover, before and after '),
        h('bdi', { dir: 'ltr' }, data.chances.join('% → ') + '%')),
      data.reply && branch(t('תגובה אפשרית לפי המנוע', 'Possible engine reply'), data.reply, data.counter),
      !data.same && branch(t('במקום זאת המנוע מציע', 'Engine alternative'), data.best, data.reasons),
      data.escapes.length > 0 && h('p', null,
        t('אחרי החלופה, גם אם היריב משחק ', 'After the alternative, even if the opponent plays '),
        h('bdi', { dir: 'ltr' }, data.alternativeReply.san),
        t(' זה כבר לא מט. אפשר לענות למשל ', ' it is no longer mate. Legal responses include '),
        h('bdi', { dir: 'ltr' }, data.escapes.join(', '))),
      data.avoidsReply && h('p', null, t('אחרי החלופה אי אפשר לשחק את אותה תגובה מיידית.', 'That exact reply is no longer legal after the alternative.'))));
}
