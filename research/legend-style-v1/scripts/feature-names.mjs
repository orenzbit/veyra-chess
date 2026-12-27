// Extracted from 03-features.mjs so later steps can import it without re-running extraction.
export const FEATURE_NAMES = {
  capture: 'יש הכאה חוקית → הוכה כלי', check: 'יש שח חוקי → ניתן שח', queen_trade: 'אפשר להכות מלכה במלכה → הוכתה',
  piece_trade: 'יש הכאה שווה (קל/צריח) → בוצעה', offer: 'המסע מאפשר ליריב לזכות ב־2+ נקודות חומר נטו (הצעת חומר)',
  sacrifice_kept: 'הצעת חומר שאחרי 4 חצאי־מסעים נשאר בה גירעון 2+', pawn_break: 'יש מסע רגלי שתוקף רגלי → בוצע',
  castle: 'הצרחה חוקית → בוצעה עכשיו', storm: 'הצרחות בצדדים הפוכים ויש קידום רגלי אל מלך היריב → בוצע',
  develop: 'עד מסע 15, יש קל בשורת הבית שאפשר לפתח → פותח', into_half: 'כלי (לא רגלי/מלך) יכול להיכנס לחצי היריב → נכנס',
  retreat: 'כלי יכול לסגת → נסוג', king_center: 'סיום: מלך יכול להתקרב למרכז → התקרב', rook_open: 'צריח יכול לעבור לטור פתוח → עבר',
};
