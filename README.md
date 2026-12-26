# GTEC Edappal

A small attendance register: sign up, add students with their course, class
schedule, and optional contact/details, then mark attendance by date. Filter
the register by course or class time, and delete entries added by mistake.

## Run locally

1. Create a Supabase project and run
   [`supabase/14-simple-attendance-platform.sql`](./supabase/14-simple-attendance-platform.sql),
   then [`supabase/15-student-course-and-time.sql`](./supabase/15-student-course-and-time.sql),
   then [`supabase/16-student-class-end-time.sql`](./supabase/16-student-class-end-time.sql),
   then [`supabase/17-student-contact-and-details.sql`](./supabase/17-student-contact-and-details.sql),
   in its SQL Editor.
   If you already ran migrations 14 through 16, run only migration 17.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.env` (see
   [`.env.example`](./.env.example)).
3. Enable email signups in Supabase Auth, then run `npm run dev`.

For deployment instructions, see [DEPLOYMENT.md](./DEPLOYMENT.md).
