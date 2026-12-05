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

## Teacher signup and admin approval

1. If this Supabase project is not set up yet, run `01-attendance-tables.sql`,
   `02-teacher-only-row-security.sql`, and `03-optional-late-arrival.sql` once,
   in that order. Then run `04-teacher-signup-approval.sql`, followed by
   `05-departments-and-student-enrollments.sql`. If the first four migrations
   were already applied, run only migration 05. Run each migration once.
   Existing Auth users are retained as approved teachers, and existing student
   records are converted into enrollments in their teacher's department.
2. In **Authentication → Sign In / Providers → Email**, allow signups and turn
   off email confirmation to match this app's signup flow. With confirmation
   disabled, admin approval is the access gate; signup email ownership is not
   verified.
3. Create a separate admin user in **Authentication → Users** after running
   both migrations. Do not use a teacher signup to create an admin.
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
   menu. It includes signup approvals, teacher account and access management,
   department setup, and student/enrollment management. Teachers must select an
   active department when requesting access.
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
