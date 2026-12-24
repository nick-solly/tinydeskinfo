# Update minor and patch dependencies Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or build to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move every dependency to the newest version inside its current major version.

**Architecture:** Four commits on one branch, from low risk to higher risk: build tools, runtime libraries, 0.x libraries, Supabase functions. A 0.x minor version can contain breaking changes, so those packages have their own commit that you can revert alone.

**Tech Stack:** pnpm 10, Next.js 14, React 18, tRPC 11, Drizzle, Tailwind CSS 3, Supabase Edge Functions (Deno)

---

## Before you start

- The pnpm and CI changes must be on `main` first.
- `DATABASE_URL` in `.env` is the production database. Do not run `pnpm db:migrate` or `pnpm db:push` in this plan. CI tests the migrations on an empty database.
- `pnpm build` reads from the production database. It does not write.
- All package arguments are in quotes because PowerShell gives `@` a special meaning.

All four tasks were tried on 2026-12-24 in a separate clone with an empty Postgres 15 database. Lint, typecheck, migrations, build and `deno check` passed. The home page, `/api/revalidate` and the tRPC `hello` query gave the same results before and after. The only source changes needed were the formatting of two files. The rename in Task 2, Step 2 was not part of the trial.

## Versions

| Package                                                         | From          | To       | Task |
| --------------------------------------------------------------- | ------------- | -------- | ---- |
| `typescript`                                                    | 5.5.4         | 5.9.3    | 1    |
| `eslint`                                                        | 8.57.0        | 8.57.1   | 1    |
| `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser` | 8.2.0         | 8.77.0   | 1    |
| `prettier`                                                      | 3.3.3         | 3.10.3   | 1    |
| `prettier-plugin-tailwindcss`                                   | 0.6.6         | 0.8.1    | 1    |
| `postcss`                                                       | 8.4.41        | 8.5.35   | 1    |
| `tailwindcss`                                                   | 3.4.10        | 3.4.19   | 1    |
| `@types/node`                                                   | 20.16.1       | 20.19.43 | 1    |
| `@types/react`                                                  | 18.3.4        | 18.3.33  | 1    |
| `@types/react-dom`                                              | 18.3.0        | 18.3.7   | 1    |
| `next`                                                          | 14.2.17       | 14.2.35  | 2    |
| `eslint-config-next`                                            | 14.2.6        | 14.2.35  | 2    |
| `@trpc/client`, `@trpc/react-query`, `@trpc/server`             | 11.0.0-rc.485 | 11.37.2  | 2    |
| `@tanstack/react-query`                                         | 5.52.1        | 5.108.9  | 2    |
| `@tanstack/react-table`                                         | 8.20.5        | 8.21.3   | 2    |
| `@radix-ui/react-dropdown-menu`                                 | 2.1.2         | 2.3.1    | 2    |
| `@radix-ui/react-select`                                        | 2.1.2         | 2.5.1    | 2    |
| `@radix-ui/react-slot`                                          | 1.1.0         | 1.5.4    | 2    |
| `postgres`                                                      | 3.4.5         | 3.4.11   | 2, 4 |
| `superjson`                                                     | 2.2.1         | 2.2.7    | 2    |
| `tailwind-merge`                                                | 2.5.4         | 2.6.2    | 2    |
| `zod`                                                           | 3.23.8        | 3.25.76  | 2    |
| `class-variance-authority`                                      | 0.7.0         | 0.7.1    | 2    |
| `drizzle-orm` (app)                                             | 0.33.0        | 0.45.4   | 3    |
| `drizzle-orm` (Supabase functions)                              | 0.36.1        | 0.45.4   | 4    |
| `drizzle-kit`                                                   | 0.24.2        | 0.31.11  | 3    |
| `@t3-oss/env-nextjs`                                            | 0.10.1        | 0.13.11  | 3    |
| `lucide-react`                                                  | 0.456.0       | 0.577.0  | 3    |

The license gate returned `ALLOW` for every version in this table (MIT, ISC, Apache-2.0 or Unlicense).

Already on the newest version in their major: `clsx`, `react`, `react-dom`, `server-only`, `tailwindcss-animate`, `@types/eslint`, `eslint-plugin-drizzle`, `husky`, `lint-staged`.

Not included:

- **`geist` 1.3.1 to 1.10.0:** the license gate returned `BLOCK npm geist@1.10.0 OFL-1.1`. The installed version has the same license (SIL Open Font License), so a human can approve it with a line in `.license-exceptions`.
- **Next.js 15 or 16:** this is a major update. It is the most important follow-up. `pnpm audit` still reports three critical advisories for 14.2.35, and their fixes exist only in 15.5.24 and 15.5.28 or later. Two of them affect the Image Optimization API. The third affects servers hosted on Windows.
- **Other major updates:** React 19, Tailwind CSS 4, zod 4, ESLint 10, TypeScript 7, `@tanstack/react-table` 9, `tailwind-merge` 3, `postgres` 4, `lucide-react` 1 and `@types/node` 26.

## Files

- Modify: `package.json`, `pnpm-lock.yaml` (Tasks 1 to 3)
- Modify: `src/app/_components/DataTableColumnHeader.tsx`, `src/app/_components/ui/button.tsx` (Task 1, formatting only)
- Modify: `src/trpc/react.tsx` (Task 2)
- Modify: `supabase/functions/refresh/deno.json`, `supabase/functions/test/deno.json` (Task 4)

---

### Task 1: Build tools

TypeScript comes first because tRPC 11.37.2 needs TypeScript 5.7.2 or later.

- [ ] **Step 1: Create the branch**

```bash
git switch -c chore/update-dependencies main
pnpm install --frozen-lockfile
```

- [ ] **Step 2: Update the packages**

```bash
pnpm add -D 'typescript@^5.9.3' 'eslint@^8.57.1' '@typescript-eslint/eslint-plugin@^8.77.0' '@typescript-eslint/parser@^8.77.0' 'prettier@^3.10.3' 'prettier-plugin-tailwindcss@^0.8.1' 'postcss@^8.5.35' 'tailwindcss@^3.4.19' '@types/node@^20.19.43' '@types/react@^18.3.33' '@types/react-dom@^18.3.7'
```

Expected: exit code 0. A deprecation warning for `eslint@8.57.1` is normal, because all of ESLint 8 is deprecated.

- [ ] **Step 3: Apply the new Prettier formatting**

Prettier 3.10 formats long `extends` clauses differently.

```bash
pnpm prettier:write
git diff --stat -- src
```

Expected: only `DataTableColumnHeader.tsx` and `ui/button.tsx` change.

- [ ] **Step 4: Check**

```bash
pnpm lint
pnpm typecheck
pnpm prettier:check
pnpm build
```

Expected: every command exits with code 0.

- [ ] **Step 5: Commit**

```bash
git add package.json pnpm-lock.yaml src/app/_components/DataTableColumnHeader.tsx src/app/_components/ui/button.tsx
git commit -m "chore: update build tools to latest minor versions"
```

### Task 2: Runtime libraries

Update the three tRPC packages in one command. Each one needs exactly the same version of the others. Do not use `pnpm update` for them: `@trpc/react-query` is deprecated from 11.29.0, so a tool that skips deprecated versions can select 11.28.5 and break the match.

- [ ] **Step 1: Update the packages**

```bash
pnpm add 'next@^14.2.35' '@trpc/client@^11.37.2' '@trpc/react-query@^11.37.2' '@trpc/server@^11.37.2' '@tanstack/react-query@^5.108.9' '@tanstack/react-table@^8.21.3' '@radix-ui/react-dropdown-menu@^2.3.1' '@radix-ui/react-select@^2.5.1' '@radix-ui/react-slot@^1.5.4' 'postgres@^3.4.11' 'superjson@^2.2.7' 'tailwind-merge@^2.6.2' 'zod@^3.25.76' 'class-variance-authority@^0.7.1'
pnpm add -D 'eslint-config-next@^14.2.35'
pnpm list '@trpc/*'
```

Expected: exit code 0, no `unmet peer` lines, and all three tRPC packages at 11.37.2. A deprecation warning for `@trpc/react-query` is normal.

- [ ] **Step 2: Use the stable name of the tRPC link**

`unstable_httpBatchStreamLink` still works, but it is now a deprecated alias of `httpBatchStreamLink`. In `src/trpc/react.tsx`, change the import:

```tsx
import { httpBatchStreamLink, loggerLink } from "@trpc/client";
```

In the `links` array of the same file, change `unstable_httpBatchStreamLink({` to:

```tsx
        httpBatchStreamLink({
```

- [ ] **Step 3: Check**

```bash
pnpm lint
pnpm typecheck
pnpm prettier:check
pnpm build
```

Expected: every command exits with code 0. The `/` route has a First Load JS of about 162 kB. It was 150 kB before.

- [ ] **Step 4: Test the app in a browser**

Run `pnpm start` and open `http://localhost:3000`. Radix and TanStack Table control these parts of the page, and no automated test covers them:

1. The table shows videos.
2. Click a column header and sort in both directions.
3. Type in the search field and check that the rows change.
4. Change the page size in the select below the table, then go to the next page.

- [ ] **Step 5: Test the API routes**

With `pnpm start` still running, use Git Bash:

```bash
curl -s -G --data-urlencode 'input={"json":{"text":"x"}}' http://localhost:3000/api/trpc/video.hello
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/api/revalidate
```

Expected: `{"result":{"data":{"json":{"greeting":"Hello x"}}}}`, then `401`.

- [ ] **Step 6: Commit**

```bash
git add package.json pnpm-lock.yaml src/trpc/react.tsx
git commit -m "chore: update runtime libraries to latest minor versions"
```

### Task 3: 0.x libraries

`drizzle-orm` 0.45.2 and later fix a high severity SQL injection advisory about SQL identifiers. `drizzle-orm` and `drizzle-kit` go together. `@t3-oss/env-nextjs` 0.13 needs zod 3.24 or later, which Task 2 installs.

- [ ] **Step 1: Update the packages**

```bash
pnpm add 'drizzle-orm@^0.45.4' '@t3-oss/env-nextjs@^0.13.11' 'lucide-react@^0.577.0'
pnpm add -D 'drizzle-kit@^0.31.11'
```

Expected: exit code 0.

- [ ] **Step 2: Check that Drizzle reads the schema in the same way**

This command compares local files only. It does not connect to the database.

```bash
pnpm db:generate
git status --short drizzle
```

Expected: `No schema changes, nothing to migrate`, and no output from `git status`. If a new migration file appears, stop and find out why.

- [ ] **Step 3: Check**

```bash
pnpm lint
pnpm typecheck
pnpm prettier:check
pnpm build
```

Expected: every command exits with code 0.

- [ ] **Step 4: Check the icons in a browser**

Run `pnpm start`, open `http://localhost:3000` and check that the sort icons, the pagination icons and the icons in the column menu are visible.

- [ ] **Step 5: Commit**

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore: update drizzle, t3-env and lucide"
```

### Task 4: Supabase functions

The functions import `src/server/db/schema.ts` from the app. This task gives them the same `drizzle-orm` version as the app. `@googleapis/youtube@19` has no fixed minor version, so it needs no change.

- [ ] **Step 1: Update both import maps**

In `supabase/functions/refresh/deno.json` and `supabase/functions/test/deno.json`, replace these four lines:

```json
    "drizzle-orm": "npm:drizzle-orm@0.45.4",
    "drizzle-orm/postgres-js": "npm:drizzle-orm@0.45.4/postgres-js",
    "drizzle-orm/pg-core": "npm:drizzle-orm@0.45.4/pg-core",
    "postgres": "npm:postgres@3.4.11",
```

- [ ] **Step 2: Check the types**

This step needs Deno 2 (`scoop install deno`). Run the command in `supabase/functions/refresh`, then in `supabase/functions/test`:

```bash
deno check --node-modules-dir=none --no-lock index.ts
```

Expected: `Check index.ts` and exit code 0 in both directories.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/refresh/deno.json supabase/functions/test/deno.json
git commit -m "chore: match drizzle and postgres versions in supabase functions"
```

### Task 5: Release

- [ ] **Step 1: Open a pull request**

```bash
git push -u origin chore/update-dependencies
gh pr create --fill
gh pr checks --watch
```

Expected: `lint`, `typecheck`, `prettier:check` and `build` pass.

- [ ] **Step 2: Test the Vercel preview**

Repeat the browser checks from Task 2, Step 4 and Task 3, Step 4 on the preview URL. The preview uses the transaction pooler, which local development does not.

- [ ] **Step 3: Merge, then deploy the functions**

Deploy `test` first, because it is simpler. Deploy `refresh` only when `test` works.

```bash
supabase functions deploy test
supabase functions deploy refresh
```

Then run `refresh` once and check in the Supabase logs that it finishes without errors.

Do not squash the pull request, because a rollback needs the separate commits. To undo a problem, revert the commits from newest to oldest until the problem is gone. Later commits need earlier ones: `@t3-oss/env-nextjs` 0.13 (Task 3) needs zod 3.24 or later (Task 2), and tRPC 11.37 (Task 2) needs TypeScript 5.7.2 or later (Task 1). If you revert Task 4, deploy the functions again.
