# Contributing

## What to send

- **A bug, or a concert with a wrong tag or website:** open an
  [issue](https://github.com/nick-solly/tinydeskinfo/issues/new/choose). The tags are in the production
  database, so a pull request cannot correct them.
- **A small fix:** open a pull request.
- **A new feature or a large change:** open an issue first, so that we can agree on it before you spend
  time on it.

## Set up

Follow [Run it locally](README.md#run-it-locally). `.env.example` has the address of the local
database, so nothing that you do can change the live site.

`pnpm install` sets up the Git hooks:

- Before each commit, ESLint and Prettier fix the staged files.
- Before each push, TypeScript checks the whole project.

## Checks

GitHub Actions runs these checks on every pull request. All of them must pass before a merge:

```bash
pnpm lint
pnpm typecheck
pnpm prettier:check
pnpm test
pnpm build
pnpm test:browser
```

It also runs `deno check` on `supabase/functions/refresh`.

### Database tests

`pnpm test` skips the database tests unless `TEST_DATABASE_URL` is set. They need an empty local
Postgres. They delete all rows in it, so do not use the database with the sample concerts.

```bash
docker run -d --rm --name tinydesk-test -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55432:5432 postgres:15
export TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55432/postgres"
pnpm test
```

In PowerShell, replace the second line:

```powershell
$env:TEST_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:55432/postgres"
```

### Browser tests

`pnpm test:browser` checks the layout in Chromium, Firefox and WebKit, the browser engine of Safari. It
uses the phone, tablet and desktop sizes in `playwright.config.ts`. It tests the production build with
the sample concerts, and loads nothing from YouTube:

```bash
pnpm exec playwright install chromium firefox webkit
pnpm build
pnpm test:browser
```

After a change to the app, run `pnpm build` again before the tests. To test one browser, add
`--project "webkit *"`.

CI also runs the WebKit tests in Safari 18.2, with Playwright 1.50. Older versions of Safari have layout
bugs that the newest WebKit does not have.

## Database changes

Change `src/server/db/schema.ts`, then run `pnpm db:generate` and `pnpm db:migrate`. Commit the new files
in `drizzle/`.

## Commits and pull requests

- Start the title with a type, as in [Conventional Commits](https://www.conventionalcommits.org). For
  example: `fix: show the concert window in Safari`. The types in use are `feat`, `fix`, `refactor`,
  `perf`, `test`, `style`, `docs`, `ci` and `chore`.
- Keep each pull request to one subject.
- Add a test for a bug fix or a new behaviour.
- Add screenshots of changes that visitors can see, on a phone and on a desktop.

Your contribution gets the [MIT licence](LICENSE) of the project.
