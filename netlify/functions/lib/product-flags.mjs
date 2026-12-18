// Defaults for deployed handlers. Explicit operator settings (including false)
// take priority. Authentication and puzzle allowlists remain independent.
export const productEnv = {
  ANALYZE_YOURSELF_ENABLED: 'true',
  COACH_EXPLAIN_ENABLED: 'true',
  DECISIVE_MOMENTS_ENABLED: 'true',
  WEEKLY_REPORT_ENABLED: 'true',
  LEARNING_PATH_ENABLED: 'true',
  DNA_PLAN_ENABLED: 'true',
  MISTAKE_REVIEW_ENABLED: 'true',
  DAILY_STREAK_ENABLED: 'true',
  PUZZLES_SERVER_ENABLED: 'true',
  ...process.env,
};
