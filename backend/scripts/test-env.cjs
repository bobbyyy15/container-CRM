// Loaded before the unit tests (see "test" in package.json). The tests never call Supabase,
// but importing the app's modules validates the environment, so a fresh clone without
// backend/.env failed four test files before a single assertion ran. A real .env still
// wins; these placeholders only fill what is missing and point at nothing reachable.
require('dotenv').config({ quiet: true });
process.env.SUPABASE_URL ??= 'http://127.0.0.1:54321';
process.env.SUPABASE_SECRET_KEY ??= 'unit-test-placeholder';
