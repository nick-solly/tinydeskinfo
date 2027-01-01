# Tiny Desk Info

Explore NPR's Tiny Desk Concerts by genre, instrument and more, at
[www.tinydesk.info](https://www.tinydesk.info).

![The home page, with a filter panel on the left and a grid of concerts](docs/screenshot.jpg)

This is an unofficial fan project, not connected to NPR. The data about the videos comes from
[NPR Music on YouTube](https://www.youtube.com/@nprmusic).

## How it works

- The site is a [Next.js](https://nextjs.org) app that reads from a Postgres database with
  [Drizzle](https://orm.drizzle.team).
- A Supabase Edge Function, `supabase/functions/refresh`, gets the videos from the YouTube API every
  hour.
- The tagger, `scripts/tagger`, uses Claude to decide which videos are concerts, and to tag them with
  genres, vibes and instruments.

[CONTEXT.md](CONTEXT.md) explains the words that the code uses, such as "broad tag".

## Run it locally

You need Node.js 26, pnpm 10 and Docker. You do not need an account or an API key.

```bash
git clone https://github.com/nick-solly/tinydeskinfo.git
cd tinydeskinfo
cp .env.example .env
docker run -d --name tinydesk-dev -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55434:5432 postgres:15
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Then open http://localhost:3000. It shows 120 sample concerts. They have no pictures, and their videos
do not play, because they are not on YouTube.

## Contributing

Bug reports and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. To report a
security problem, see [SECURITY.md](SECURITY.md).

[docs/operations.md](docs/operations.md) describes how the live site runs.

## Licence

The code has the [MIT licence](LICENSE). The licence does not cover the cartoon on the about page
(`src/app/about/nick-tiny-desk.png`), or the pictures in the screenshot above, which belong to their
owners.
