# GitHub Pages deployment

Running `npm run build` creates a production build and publishes the contents
of `dist` to the `gh-pages` branch. This command pushes to GitHub using your
local Git credentials. Use `npm run build:local` when you only want to build
without deploying.

## One-time setup

1. Run `npm run build` locally. It will publish the build to the `gh-pages`
   branch. Make sure your Git remote points to
   `https://github.com/fayisdotdev/gtecedappal.git` and your GitHub
   credentials are configured.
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
