# GTEC Institutional Attendance & Control

Mobile-first institutional attendance workspace built with React, Vite, Tailwind CSS,
Lucide Icons, React Router HashRouter, and Supabase.

## Local setup

1. Install dependencies: `npm install`.
2. Copy `.env.example` to `.env`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Start locally with `npm run dev`.
5. Build with `npm run build`.

Never put a Supabase service-role key in a `VITE_` environment variable or in browser code.

## Supabase setup

For a new database, apply the legacy migrations `01`–`13` in the documented
order, then apply `supabase/schema.sql`, followed by
`supabase/14-institutional-rbac-and-co-teaching.sql`. For a database that has
already applied `schema.sql`, apply only migration `14`. Never rerun the legacy
migrations or `schema.sql` on a live database to pick up later changes.

Back up the live database, verify its actual migration state, and rehearse the
upgrade on a staging clone before applying it to production. Keep the legacy
`public.attendance` and `public.student_enrollments` data; historical attendance
does not have trustworthy session durations and is not converted into weighted
session reports automatically.

The schema creates `profiles`, staff invitations, courses, batches, student enrollments,
variable-duration sessions, weighted-report support, attendance override requests, audit
logs, RLS policies, Postgres RPCs, and co-teacher assignments. Migration 14
adds the exact staff-management matrix, department-scoped teacher student creation,
and multiple teachers per batch while retaining `batches.teacher_id` as the
primary-teacher compatibility column. The secondary browser client used for staff
creation uses `persistSession: false` and `autoRefreshToken: false`, so it does
not replace the administrator's existing session.

The Developer/bootstrap capability is deliberately not an application role.
Create the initial CEO through a controlled Supabase database-operator procedure;
subsequent staff invitations are authorized by RPCs and RLS.

Example operator-only first CEO profile:

```sql
insert into public.profiles (
  id, full_name, email, role, is_active, approval_status
)
select id, coalesce(raw_user_meta_data ->> 'full_name', split_part(email, '@', 1)),
       email, 'ceo', true, 'approved'
from auth.users
where lower(email) = lower('ceo@institution.example')
  and not exists (
    select 1 from public.profiles existing
    where existing.id = auth.users.id
  )
on conflict (id) do nothing;
```

Replace the email with the trusted institution account. The SQL is intentionally not a
standalone service-account API; run it as an authorized Supabase database administrator.

## GitHub Pages

`vite.config.js` uses `base: './'` and the app uses `HashRouter`, allowing refresh-safe
deployment below a repository subpath. Deploy with `npm run deploy` after configuring
GitHub Pages to publish the `gh-pages` branch.