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

GitHub Actions runs lint, typecheck, formatting, tests, browser tests and a production build on every
pull request and every push to `main`. The builds use a Postgres database inside the workflow, never
the production one.

### Tests

`pnpm test` runs the tests. The database tests need an empty local Postgres, and are skipped without
one:

```powershell
docker run -d --rm --name tinydesk-test -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55432:5432 postgres:15
$env:TEST_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:55432/postgres"
pnpm test
```

These tests delete all rows in that database. They refuse a database that is not local.

### Browser tests

`pnpm test:browser` checks the layout in Chromium, Firefox and WebKit, the browser engine of Safari. It
uses the phone, tablet and desktop sizes in `playwright.config.ts`. It tests the production build, with
sample concerts from a local database, and loads nothing from YouTube:

```powershell
pnpm exec playwright install chromium firefox webkit
docker run -d --rm --name tinydesk-browser -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55433:5432 postgres:15
$env:DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:55433/postgres"
$env:REVALIDATE_SECRET = "local"
pnpm db:migrate
node e2e/seed.ts
pnpm build
pnpm test:browser
```

Use a new terminal for other commands, because this one keeps the address of the local database. After
a change to the app, run `pnpm build` again before the tests. To test one browser, add
`--project "webkit *"`.

CI also runs the WebKit tests in Safari 18.2, with Playwright 1.50. Older versions of Safari have layout
bugs that the newest WebKit does not have.

### Tagger

`pnpm tagger` decides which videos are concerts, and tags them with genres, vibes and instruments from
`src/lib/vocabulary.ts`. Run it without arguments to see the commands.

- Each command first prints the database that it uses.
- Commands that change the database do a dry run unless you add `--write`. The production database
  also needs `--production`, and a local database refuses it.
- `trial` has no dry run. It costs money at once (less than USD 2).
- Each tag stores its source: `text`, `image`, `knowledge` (a genre or a vibe that the model knew without
  support in the text) or `manual`. `delete-image-tags` and `delete-knowledge-tags` delete one source for
  all videos, but never a vibe.
- If the id of a video starts with "-", put it last, after `--`:
  `pnpm tagger correct --type clip --write -- -WJYjDu-33Y`
- After you correct the type of a video, the next run tags it again.
- If `import-review` skips videos without an answer, import the review again after the full run, and
  before you correct tags by hand.

The workflow "Tag new concerts" runs it every day. It uses its own database user, which can read
videos and can change only the two concert tables and the table of websites:

```sql
CREATE ROLE tagger LOGIN PASSWORD '<password>';
GRANT USAGE ON SCHEMA public TO tagger;
GRANT SELECT ON tinydeskinfo_video TO tagger;
GRANT SELECT, INSERT, UPDATE, DELETE ON tinydeskinfo_concert, tinydeskinfo_concert_tag TO tagger;
CREATE POLICY tagger_read ON tinydeskinfo_video FOR SELECT TO tagger USING (true);
CREATE POLICY tagger_all ON tinydeskinfo_concert TO tagger USING (true) WITH CHECK (true);
CREATE POLICY tagger_all ON tinydeskinfo_concert_tag TO tagger USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON tinydeskinfo_artist_site TO tagger;
CREATE POLICY tagger_all ON tinydeskinfo_artist_site TO tagger USING (true) WITH CHECK (true);
```

#### Vibes

A vibe is how the music of a concert feels, for example "Calm". Its own command finds it, from the title,
the artist and the description:

- `find-vibes` asks for each concert that visitors can see and that is new, or has a new title, artist or
  description. The dry run shows how many, and the cost. `--all` asks for all of them again. No workflow
  runs it yet, so run it by hand.
- `run` never changes vibes, and `find-vibes` never changes genres or instruments.
- `trial --vibes`, `review --vibes` and `import-review <file> --vibes` compare the models on 50 concerts.
  `trial --vibes` costs money at once (less than USD 1). With `--write`, `import-review` also saves the
  review as corrections.
- To correct a vibe by hand: `pnpm tagger correct <video-id> --add calm --reject intense --write`. The
  jobs never change such a vibe.

#### Websites of artists

The tagger also finds the address behind the button "Visit website" in the concert window:

- `find-sites` searches the web once for each new artist, and opens the page to check that it belongs to
  the artist. "Tag new concerts" runs it every day, after the tags. It costs about USD 0.02 for each
  artist.
- `check-sites` opens every link again, because old domains often become betting sites. The workflow
  "Check links to artists' websites" runs it every quarter. It costs about USD 0.30.
- Both reports list the links that a person can check. They are in `.tagger/`, and in the log of the
  workflow.
- To set or remove a link by hand, write the name of the artist as the site shows it. The jobs never
  change such a link:

```bash
pnpm tagger set-site "Agnes Obel" --url https://www.agnesobel.com/ --write --production
pnpm tagger set-site "Agnes Obel" --none --write --production
```

The `refresh` function runs every hour from a pg_cron job in the production database. It deletes
videos that YouTube has not returned for 30 days, with their tags and corrections. If YouTube returns
fewer than 90% of the stored videos, it changes nothing.

### Drizzle Migrations

```bash
drizzle-kit generate
drizzle-kit migrate
```

### Supabase Edge Functions

A merge does not deploy the functions. After a change to `refresh`, deploy it by hand:

```bash
supabase functions deploy refresh
```

To check that it works, wait for the next full hour. Then `max(updated_at)` in `tinydeskinfo_video` is
a few minutes old at most.

To invoke locally:

1. Run `supabase start`
2. Make an HTTP request: `curl -i --location --request POST "http://127.0.0.1:54321/functions/v1/test"`
