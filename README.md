# Glimmer

An open-source project for employee recognition. Peers and managers can thank
a teammate for a specific contribution, connect it to a company value, and add
optional points.

## Running locally

```sh
docker compose up -d --build --wait
```

Open [Glimmer](http://127.0.0.1:3040). The first start runs migrations and seeds
fictional teammates. Demo mode signs everyone in as the same administrator. Keep
it local and use sample data only. The demo only answers at `127.0.0.1` and
`localhost`. Run `docker compose down` to stop the app and keep the database.

To run Glimmer for your organization, see [Glimmer for Microsoft Teams](teams/README.md).

## Features

- **Recognition** shows the last 50 posts and team celebrations in the next 30
  days. Each person can send up to 30 recognitions an hour, with or without
  points. Optional writing tips look for an action and its impact using English
  text patterns in your browser. They never block sending. Glimmer saves only
  your tip visibility preference in the browser.
- **My Recognition** shows your latest 200 posts, given and received combined,
  including posts without points. The points total covers all time. Giving
  allowances reset monthly at midnight UTC.
- **Admin** lets you set the company name shown on work anniversaries and
  manage values, allowances, employee milestones, locations and CSV exports.
  Exports include both selected dates in UTC, one row per recognition, including
  zero-point posts. Use the entry ID to avoid double-counting. All dollar
  conversion and redemption happen outside Glimmer.

## Develop

Use Node.js 24 and pnpm 11.25.0. Stop the Compose app first. Copy `.env.example`
to `.env` for local development if you do not already have one.

```sh
docker compose up -d --wait db
pnpm install --frozen-lockfile
pnpm dev
```

Open the Vite URL. The React client proxies API requests to Fastify on port
3040. Use `pnpm test` and `pnpm build` to check changes. After editing the
Drizzle schema, run `pnpm db:generate` and review the migration before
restarting the server.

Server tests need their own database and are skipped without `TEST_DB_PORT`:

```sh
DB_PORT=5449 docker compose -p glimmer-test up -d --wait db
TEST_DB_PORT=5449 pnpm test
docker compose -p glimmer-test down -v
```

GitHub runs the tests and build on every pull request and every push to `main`.

## License

[MIT](LICENSE)
