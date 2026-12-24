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

To run the app locally with Node.js 26:

1. Copy `.env.example` to `.env` and fill in the values. Percent-encode special characters in the
   password.
2. Run `yarn install`
3. Run `yarn dev`

Both connections use the same production database. `yarn db:push`, `yarn db:migrate` and edits in
`yarn db:studio` change live data.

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
