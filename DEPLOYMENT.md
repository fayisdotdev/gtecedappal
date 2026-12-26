# GTEC Edappal attendance

The app lets a user create an account, keep a private list of students with
their courses, class schedules, and optional details, filter the list, and mark
attendance by date.

## Supabase setup

1. Create a Supabase project and open **SQL Editor**.
2. Run migrations `14-simple-attendance-platform.sql` through
   `17-student-contact-and-details.sql` in numeric order. Together they create
   the student and attendance tables, add course, schedule, and optional
   contact/details fields, and restrict each account to its own records. If
   you already ran migrations 14 through 16, run only migration 17.
3. In **Authentication → Providers → Email**, enable email signups. If email
   confirmation is enabled, users confirm their address before signing in.
4. Add the project URL and anon/publishable key to `.env`:

   ```text
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
   ```

5. Run `npm run dev` to start the app locally.

The migration is standalone; the older SQL files are kept for existing
installations but are not required by this app. Existing records in the older
tables are left untouched and do not appear in the new register.

## GitHub Pages

Vite builds the app for `/gtecedappal/` in production and `/` locally. Run
`npm run build` to create `dist`, or `npm run deploy` to publish it to the
`gh-pages` branch using your local Git credentials. In GitHub, set **Settings
→ Pages → Build and deployment → Source** to **Deploy from a branch**, then
select `gh-pages` and `/ (root)`.

Set the Supabase Auth **Site URL** and allowed redirect URL to
`https://fayisdotdev.github.io/gtecedappal/`.

The URL and anon/publishable key are public browser values. Never put the
Supabase service-role key in this app; keep row-level security enabled.
