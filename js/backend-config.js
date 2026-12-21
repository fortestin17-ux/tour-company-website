/* =========================================================================
   SAMPLE TOURS – backend connection (public values only)

   Leave supabaseUrl and supabaseAnonKey empty to run in demo mode: accounts,
   bookings and admin edits are kept in this browser (no database needed).

   To connect a real backend, fill in the two values from Supabase
   (Project Settings → API) or run `node scripts/supabase-setup.mjs`, which writes
   them for you. The anon key is designed to be public: every table is protected
   by row-level security (supabase/migrations/0001_schema.sql).

   siteUrl is the customer homepage the admin site previews and links to
   (empty = same site, for local testing).
   ========================================================================= */
window.SITE_BACKEND = {
  supabaseUrl: '',       // e.g. 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: '',   // the "anon public" key
  siteUrl: '',           // e.g. 'https://example.com'
};
