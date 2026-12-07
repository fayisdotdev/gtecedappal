# GitHub Pages deployment

Running `npm run build` creates a production build in `dist`. Running
`npm run deploy` builds the app and publishes `dist` to the `gh-pages` branch.
Publishing pushes to GitHub using your local Git credentials.

## One-time setup

1. Make sure your Git remote points to
   `https://github.com/fayisdotdev/gtecedappal.git` and your GitHub
   credentials are configured. Run `npm run build` to build locally, then
   `npm run deploy` to publish. The deploy command runs the build automatically,
   so you can also run only `npm run deploy`.
2. In GitHub, open **Settings → Pages** and set **Build and deployment → Source**
   to **Deploy from a branch**. Select `gh-pages` and `/ (root)`.
3. In Supabase, set the Auth **Site URL** to
   `https://fayisdotdev.github.io/gtecedappal/`. Add that same URL to the
   allowed redirect URLs so teacher invitation links return to the deployed app.

The app's Supabase URL and anon/publishable key are included in browser code.
That key is intended to be public; never use the Supabase service-role key in
this frontend. Keep row-level security enabled on the database tables.

Vite uses the `/gtecedappal/` base path for production builds and `/` for
the local development server.

## Environment variables

Create `.env` locally from `.env.example`:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-publishable-or-anon-key
```

The publishable/anon key is public. Supabase RLS must remain enabled and the
service-role key must not be added to Vite or GitHub Pages environment variables.
Set Supabase Auth's Site URL to `https://fayisdotdev.github.io/gtecedappal/`
and add that URL to Allowed Redirect URLs.

## Database migration order

Before `supabase/schema.sql`, back up the live database and review/apply the
project's existing migrations 01-13. Run the upgrade once in a staging project
and validate every role, policy, and RPC before production.

The upgrade is not Edge-Function based. Authorization is implemented with RLS,
PostgreSQL functions/RPCs, and an `AFTER INSERT ON auth.users` profile trigger.
No database action should require a service-role key from the browser.

## Current institutional app migration

For the current institutional app, use the steps in the README and apply
`supabase/14-institutional-rbac-and-co-teaching.sql` after `schema.sql`. If
`schema.sql` has already been applied, do not rerun it: migration 14 is the
forward-only upgrade for the management matrix and batch teacher assignments.
Back up first and rehearse against staging.

The rest of this section describes the legacy teacher-signup application. It is
reference material only; do not follow it for current institutional-account
setup or rerun those SQL migrations on an upgraded database.

## Legacy teacher signup and admin approval (reference only)

1. If this Supabase project is not set up yet, run `01-attendance-tables.sql`,
   `02-teacher-only-row-security.sql`, and `03-optional-late-arrival.sql` once,
   in that order. Then run `04-teacher-signup-approval.sql`,
   `05-departments-and-student-enrollments.sql`,
   `08-teacher-lifecycle-management.sql`, and
   `09-department-shared-teacher-access.sql`, then
   `10-attendance-teacher-audit.sql` and
   `11-admin-record-deletion.sql` and
   `12-subject-wise-attendance.sql` and
   `13-department-head-history-access.sql`, in that order. If migration 05 was
   already successfully applied, do not rerun it; run any missing migrations
   08 and 09, then run any missing migrations 10 through 13 in order. Run each
   migration once.
   Existing Auth users are retained as approved teachers, and existing student
   records are converted into enrollments in their teacher's department.
2. In **Authentication → Sign In / Providers → Email**, allow signups and turn
   off email confirmation to match this app's signup flow. With confirmation
   disabled, admin approval is the access gate; signup email ownership is not
   verified.
   If migration 05 was applied before the department signup policy fix, also
   run `07-department-signup-read-policy.sql` to allow public signup to list
   active departments.
3. Create a separate admin user in **Authentication → Users** after running
   the required database migrations. Do not use a teacher signup to create an
   admin.
4. In the SQL Editor, replace the example email below with the admin user's
   email and run the statement:

   ```sql
   insert into public.admins (user_id)
   select id
   from auth.users
   where lower(email) = lower('admin@example.com')
   on conflict (user_id) do nothing;
   ```

5. Sign in with that admin account and open **Admin workspace** from the account
   menu. **Signup requests** is where pending teachers are approved or declined.
   Under **Teachers**, use the Approved, Active, Deactivated, and Declined
   filters to manage accounts. A declined teacher can be approved and activated
   there without submitting another request. Under **Departments**, assign up
   to two active, approved teachers in each department as HODs; HOD access is
   removed automatically if their department or teacher access changes.
   Student/enrollment management and attendance history are also available to
   admins. Active approved teachers can see students and manage attendance for
   all active enrollments in their department, but not in other departments.
   Teachers must select an active department when requesting access. Pending
   requests can be moved to another active department before approval.
6. Existing students receive separate global identities with blank school-wide
   IDs. An admin should enter the verified school-wide ID for each record.
   Matching IDs combine records; names alone are never used to merge students.
   Each department enrollment keeps its own attendance history. Add another
   enrollment when a student belongs to multiple departments; moving an
   enrollment changes its department while keeping that enrollment's history.
   Teachers can add students with the same school-wide ID in their department.
   Existing records without a department are placed in an inactive `Unassigned`
   department. Assign those teachers to an active department, then move their
   enrollments to match so they can manage the records again. For a new project,
   add active departments before inviting teachers.
7. Teachers must fill in their name and subject under **Profile** before they
   can mark or change attendance. Tapping the currently selected Present or
   Absent button again clears that day's mark. Latest marker details remain
   visible to department teachers. Only main admins and assigned HODs can open
   full attendance history: admins can browse it in **Attendance history**;
   HODs can use **History** beside a student. History includes each mark,
   update, and clear action, with the teacher's name, email, and subject.
   Regular teachers cannot read audit history. Older records from before
   migration 10 may not have a recoverable marker; if migration 05 was already
   applied before the marker preservation change, the old `teacher_id` may
   already have been dropped.
8. Under **Students**, an admin can remove one department enrollment while
   keeping the student's other enrollments, or permanently delete the student
   and all enrollments. Both actions remove current attendance rows; attendance
   audit snapshots are retained. Under **Departments**, deletion is enabled
   only when no teacher requests/accounts or student enrollments reference that
   department. Move teachers in **Teachers** (or pending requests in **Signup
   requests**) and move or remove student enrollments first. Deactivation
   remains available when records should be kept.
9. Attendance is recorded separately for each teacher profile subject. Teachers
   in the same department share the student list, while different subjects have
   independent marks for the same student and date. Teachers with the same
   subject share that subject's mark. Older marks without a recoverable subject
   are preserved and identified as historical, but are not included in a
   subject's totals.
