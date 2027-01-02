# דוח אימות

**מה התבקש:** משימת המחקר V2, שלבים P0–P5.

## בדיקות אוטומטיות
| בדיקה | נבדקו | נכשלו |
|---|---|---|
| json_parses | 38 | 0 |
| position_required_fields | 443 | 0 |
| position_replay_from_source_game | 443 | 0 |
| unique_position_ids | 443 | 0 |
| unique_fens | 443 | 0 |
| no_holdout_or_blind_positions | 443 | 0 |
| references_resolve | 154 | 0 |
| exam_isolated_from_practice | 10 | 0 |
| lesson_moves_legal | 1 | 0 |
| no_empty_files | 74 | 0 |
| rules_have_positions | 14 | 0 |
| diagnostic_resolves_and_no_exam_items | 12 | 0 |
| concepts_at_least_120 | 134 | 0 |
| concept_required_fields | 134 | 0 |
| unique_concept_id | 134 | 0 |
| unique_name_he | 134 | 0 |
| unique_name_en | 134 | 0 |
| concept_dependencies_exist | 134 | 0 |
| concept_graph_acyclic | 134 | 0 |
| concept_example_replay_from_source_game | 83 | 0 |
| concept_example_matches_detector | 83 | 0 |
| concept_example_no_holdout_blind_or_exam | 83 | 0 |
| concept_exercises_resolve_and_no_exam_items | 275 | 0 |

## ניסיון הפרכה (4 מיליון צמתים, לפני הבדיקה החוזרת)
- AGREES: 44/45
- DISPUTES: 7/15
- פתרונות: 20/21

## יעדים
| יעד | נדרש | יש | חסר |
|---|---|---|---|
| model games | 100 | 90 | 10 |
| unique learning positions | 500 | 443 | 57 |
| guess the move | 100 | 100 | 0 |
| sacrifice examples (engine ok) | 50 | 31 | 19 |
| quiet decisions | 50 | 70 | 0 |
| mistakes (engine disputes both budgets) | 30 | 23 | 7 |
| defence | 30 | 68 | 0 |
| endgames | 30 | 117 | 0 |
| Tal loss games | 20 | 5 | 15 |
| unjustified sacrifices (engine disputes) | 20 | 7 | 13 |

## לא נבדק
איכות לימודית, עוצמת המנוע, דטרמיניזם של המנוע, שילוב בממשק.

## כללי התאמה
- 10 מתוך 10 תרחישים עברו.
- כלל משחק כששיעור הטעות האמיתי 20%: נדלק בטעות ב־1.7% מהמקרים גם בבדיקה חוזרת עד 100 משחקים. ב־30% (על הסף): 19.3%.
- החישוב הוא לכלל אחד; עם 4 כללי משחק הסיכוי שאחד מהם יידלק גבוה יותר.

## מפת מושגים וגלאים
- 89 מתוך 89 מקרי בדיקה ידניים עברו, לכל 69 הגלאים. את המקרים כתבתי אני. דיוק וכיסוי של הגלאים על משחקים אמיתיים לא נמדדו.
- 63 מושגים עם דוגמה שהמנוע מקבל (מיליון צמתים), 2 עם תבנית לוח בלבד, 18 עם דוגמה מטעה.
- דוגמה תקינה אומרת שהתבנית על הלוח והמהלך לא גרוע. היא לא אומרת שהמהלך טוב בגלל המושג.
