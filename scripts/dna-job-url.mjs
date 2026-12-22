export function dnaJobUrl(base = process.env.SUPABASE_URL) {
  if (!base || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(base)) {
    throw new Error('SUPABASE_URL must be an HTTPS Supabase project URL');
  }
  return new URL('/functions/v1/chess-dna-job', base).href;
}
