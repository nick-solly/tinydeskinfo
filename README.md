# NPR Tiny Desk Concert Info

https://tinydesk.info

More info coming soon....

## Development

### Database

The app reads from a Supabase Postgres database through `DATABASE_URL`. Copy the connection strings
from **Connect** in the Supabase dashboard:

| Where  | Connection         | Port |
| ------ | ------------------ | ---- |
| Local  | Session pooler     | 5432 |
| Vercel | Transaction pooler | 6543 |

To run the app locally with Node.js 26 and pnpm 10:

1. Copy `.env.example` to `.env` and fill in the values. Percent-encode special characters in the
   password.
2. Run `pnpm install`
3. Run `pnpm dev`

Both connections use the same production database. `pnpm db:push`, `pnpm db:migrate` and edits in
`pnpm db:studio` change live data.

### Checks

`pnpm install` sets up the Git hooks:

- Before each commit, ESLint and Prettier fix the staged files.
- Before each push, TypeScript checks the whole project.

GitHub Actions runs lint, typecheck, formatting and a production build on every pull request and
every push to `main`. The build uses an empty Postgres database inside the workflow, never the
production one.

### Drizzle Migrations

```bash
drizzle-kit generate
drizzle-kit migrate
```

### Supabase Edge Functions

To deploy:

```bash
supabase functions deploy test
```

To invoke locally:

1. Run `supabase start`
2. Make an HTTP request: `curl -i --location --request POST "http://127.0.0.1:54321/functions/v1/test"`
