# Installation

This guide covers self-hosting the Release Monitor Slack app. The app runs as a single process using Socket Mode (no public URL required) and persists state in a PostgreSQL database.

---

## Requirements

### Runtime

- [Docker](https://docs.docker.com/get-docker/) (any recent version)
- A PostgreSQL database (v16+)

### Slack app

You need to create a Slack app in your workspace:

1. Go to [api.slack.com/apps](https://api.slack.com/apps) and click **Create New App -> From an app manifest**.
2. Paste the contents of [`manifest.json`](./manifest.json) from this repository.
3. Install the app to your workspace.
4. Under **OAuth & Permissions**, copy the **Bot User OAuth Token** (`xoxb-…`).
5. Under **Basic Information -> App-Level Tokens**, create a token with the `connections:write` scope and copy it (`xapp-…`).

### Forges

A forge is one instance of a code hosting platform. Each forge has a name, which is what users type as `<forge>` in the commands, and `/releases forges` lists the configured ones.

Every forge type has the same two variables, in two forms:

| Variables | Forge | Name in the commands |
|---|---|---|
| `<TYPE>_URL`, `<TYPE>_TOKEN` | The default instance of the type | The type, e.g. `github` |
| `<TYPE>_URL_<NAME>`, `<TYPE>_TOKEN_<NAME>` | An extra instance | `<NAME>` in lowercase, with dashes for underscores: `GITHUB_URL_MY_COMPANY` is `my-company` |

- The URL is the web URL of the instance, e.g. `https://github.acme.com`. The API URL is derived from it.
- The token is optional. Without one, the forge is used anonymously, and a private repository looks like one that does not exist.
- A forge exists when its URL is set. `GITHUB_URL` defaults to `https://github.com`, so `GITHUB_TOKEN` alone configures `github`.
- `<NAME>` is uppercase letters and digits, in groups separated by single underscores. A name can be used only once across all types.
- The app does not start when no forge is configured, or when a variable is invalid; the error names every problem.

The supported types are `github`, `forgejo` and `gitea`. Only `github` has a default URL: `forgejo` and `gitea` exist once their URL is set.

The name of a forge is its identity: the subscriptions are stored under it. When you rename or remove a forge, its repositories stay in the database, but are no longer polled, and `/releases list` marks them. The app also logs a warning at start.

#### GitHub

```sh
# github.com, as the forge `github`
GITHUB_TOKEN=github_pat_

# A GitHub Enterprise Server next to it, as the forge `acme`
GITHUB_URL_ACME=https://github.acme.com
GITHUB_TOKEN_ACME=ghp_

# Or: only a GitHub Enterprise Server, as the forge `github`
# GITHUB_URL=https://github.acme.com
# GITHUB_TOKEN=ghp_
```

The API is expected at `api.<host>` for `github.com` and for GitHub Enterprise Cloud with data residency (`*.ghe.com`), and at `<url>/api/v3` for GitHub Enterprise Server.

- Create a [fine-grained personal access token](https://github.com/settings/tokens?type=beta) (or a classic token with `repo` scope for private repos, `public_repo` for public-only).
- Required permission: **Contents: Read** (for private repos). Public-only repos work with no permissions set, the token is still recommended to avoid rate limits.
- Using a dedicated machine/bot account is recommended for organisations.
- Organisations can cap the maximum lifetime of fine-grained tokens. Keep the token's lifetime within the limit of every organisation you subscribe to, otherwise GitHub rejects it for all of that organisation's repos (public ones included). `/releases add` shows GitHub's reason when this happens.

#### Forgejo and Gitea

```sh
# The Forgejo of Deuxfleurs, as the forge `deuxfleurs`
FORGEJO_URL_DEUXFLEURS=https://git.deuxfleurs.fr

# Codeberg, as the forge `codeberg`, with a token
FORGEJO_URL_CODEBERG=https://codeberg.org
FORGEJO_TOKEN_CODEBERG=

# Your own Gitea, as the forge `gitea`
GITEA_URL=https://git.example.com
GITEA_TOKEN=
```

With the first one, `/releases add deuxfleurs deuxfleurs/garage` follows the releases of Garage.

- Public repositories need no token. For private ones, create an access token with read access to repositories (scope `read:repository`).
- Forgejo and Gitea serve the same API for releases, so both types work the same. Use the one that matches the instance, so that the messages name it correctly.
- Only releases are followed. A repository that only pushes tags, without creating releases, has nothing to report.
- A release has no edit time in this API. So the re-check for security notes that are added after publish reads every release of the last `SECURITY_RECHECK_HOURS` on each poll, instead of only the edited ones.
- The API has no cache check for the release list, so every poll reads the first page of releases of each repository.

---

## Setup

### 1. Configure environment variables

Copy [`.env.example`](./.env.example) to `.env` and fill in your values:

```sh
SLACK_BOT_TOKEN=xoxb-        # Bot token from Slack
SLACK_APP_TOKEN=xapp-        # App-level token for Socket Mode
GITHUB_TOKEN=github_pat_     # GitHub PAT with read access; see Forges above for more forges
DATABASE_URL=postgres://user:password@localhost/releases_db

# Optional
# POLL_CRON=0 * * * *        # How often to check releases (default: every hour)
# DIGEST_CRON=30 7 * * *     # When to send the periodic digest (default: 07:30 in CRON_TZ)
# CRON_TZ=UTC                # IANA time zone for POLL_CRON, DIGEST_CRON, and the digest dates (default: UTC)
# DATABASE_POOL_MAX=10       # Max connections in the DB connection pool (default: 10)
# SECURITY_RECHECK_HOURS=72  # How long new releases are re-checked for security notes added after publish (default: 72)
```

All tables are created in the `main` PostgreSQL schema. To use a different schema, change the hardcoded value in `src/db/schema.ts` and `drizzle.config.ts`, then regenerate and re-apply migrations.

### 2. Start the app

**docker run:**

```sh
docker run -d \
  --restart unless-stopped \
  --env-file .env \
  --name release-monitor-app \
  ghcr.io/aboutbits/release-monitor:latest
```

Once running, invite the bot to a Slack channel with `/invite @Release Monitor` and use `/releases` to get started.

---

## Tips

**Socket Mode means no ingress rules.** The app connects outbound to Slack, you do not need to expose any port or configure a reverse proxy.

**Bot protection.** The Release Monitor identifies itself to a forge with the user agent `release-monitor/<version> (+https://github.com/aboutbits/release-monitor)` and never as a browser. Bot protection in front of a forge, such as Anubis, usually lets such a client through. If it still answers with a challenge page and status 200, `/releases add` reports that the forge did not return an API response. A token does not help in that case: the admin of the forge has to allow the API path or the user agent.

**Rate limits.** The GitHub token is used for polling; keep `POLL_CRON` at one hour or longer to stay well within GitHub's REST API rate limits (5 000 requests/hour for authenticated requests). With many subscribed repos you may need to increase the interval.
