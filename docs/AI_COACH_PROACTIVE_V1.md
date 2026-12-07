# Veyra AI Coach: Proactive V1

## Purpose
Turn the AI Coach from a question-only chat into an opt-in training manager while reusing Veyra's existing deterministic Chess DNA study-plan engine.

## Runtime sequence
1. The feature is OFF by default (ai_settings.proactive_enabled=false). User must enable it and save.
2. When enabled, the AI Coach page makes one authenticated GET to /api/chess-dna?action=latest. That endpoint scopes the report to the live signed-in user. It also loads the static /data/repertoire.json file. It does not query Supabase from the browser and does not call the user's LLM provider.
3. The browser calls the existing pure buildDnaPlan from src/dna-plan.ts, using ENDGAMES and planProgress(learnProgress.done). The Learn page already uses this same algorithm.
4. The existing algorithm requires at least 5 analysed games before it labels the plan personalised. Below that threshold, Veyra explicitly says there is insufficient evidence and does not invent a weakness.
5. For a personalised report, Veyra displays the focus (openings/endgames/balanced), analysed-game count, completed goals, and up to three unfinished goals with their source reason.
6. Completion is read from existing account-synced Learn progress: opening lines count after their practice node is complete; endgames count after their practice node is complete. Completed work moves behind unfinished work.
7. Discuss this goal only prefills a general lesson question in the composer. It does not send anything. The user must explicitly press Send.
8. Only that explicit Send uses the manually selected API provider and its configured request limits. DNA/board context is still governed by the separate shareChessContext consent. With that permission off, the prompt contains only the general lesson topic.
9. Refresh makes another authenticated read of the latest saved DNA report and recomputes the plan. New game data affects recommendations after the user creates/saves a new DNA report.

## Data flow and privacy boundary
- Personal DNA report: authenticated /api/chess-dna?action=latest -> browser -> deterministic buildDnaPlan -> rendered plan.
- The LLM provider is not in this data path.
- A lesson topic is authored from the selected Veyra repertoire/endgame item and remains local in the text composer until the user presses Send.
- proactive_enabled is an existing user-owned ai_settings column. No schema change or live Supabase migration is required.
- User A's report is returned only after the server validates User A's live session and filters the database query by User A's ID. The model has no DB credentials or DB tool.

## Known V1 limitations
- This is an opt-in page-open / manual-refresh coach, not a background scheduler.
- The plan is deterministic and not LLM-generated. This avoids hidden calls and preserves explainability.
- Progress measures completion of Learn lessons/practice, not proof of chess-strength improvement. To reassess playing strength, generate a newer Chess DNA report after more games.
- The model does not autonomously start lessons, send messages, or consume quota.
- The existing DNA plan's ranking rules and its 5-game minimum remain the source of truth; this feature does not modify them.

## Acceptance gates
- Default OFF; unsaved toggle cannot be mistaken for enabled.
- Saving ON persists through GET settings; saving OFF disables the panel.
- Enabling reads only current user's latest DNA report and static repertoire.
- At least five analysed games required for personalised diagnosis.
- Existing learning progress skips completed goals.
- Plan rendering and prefilled lesson prompt make zero calls to /api/ai-coach?action=chat.
- Only explicit Send may call the manually selected provider.
- Browser test covers Hebrew UI, report load, lesson prefill, privacy setting persistence, and mobile no-overflow.