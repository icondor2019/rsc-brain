# Railway deployment

Deploy the application from the repository using `Dockerfile.railway`, not the
Compose installer. This Dockerfile omits unsupported cache mounts and `VOLUME`.
At startup it assigns the mounted backup directory to `node`, then drops root
privileges before executing the command.

Create a separate PostgreSQL service (17 or newer, with `unaccent` available).
The application applies migrations, including required extensions, when it starts.
Attach a Railway volume to the application at `/backups`.

Set these application variables (adjust `Postgres` to the database service name):

```dotenv
RSC_BRAIN_DATABASE_URL=${{Postgres.DATABASE_URL}}
RSC_BRAIN_HOST=0.0.0.0
RSC_BRAIN_PORT=8090
PORT=8090
RSC_BRAIN_LOCAL_ONLY=0
RSC_BRAIN_BACKUPS=/backups
RSC_BRAIN_TIMEZONE=America/Guayaquil
```

Also generate `RSC_BRAIN_SECRET` once, using at least 32 random characters.
Keep it stable across deployments and store it securely with recovery material.
Never commit it or the database credentials.

Use `/v1/health` as the Railway healthcheck and port `8090` as the public
domain's target port. Do not add a public TCP proxy to PostgreSQL.

The deployment in `reasonable-optimism` was observed receiving Railway edge
traffic from `100.64.0.1` through `100.64.0.4`. It uses:

```dotenv
RSC_BRAIN_TRUSTED_PROXIES=100.64.0.1,100.64.0.2,100.64.0.3,100.64.0.4,::ffff:100.64.0.1,::ffff:100.64.0.2,::ffff:100.64.0.3,::ffff:100.64.0.4
```

This is an exact proxy allowlist, not a wildcard. Recheck the peer address if
Railway changes its routing. Do not trust arbitrary forwarded headers or enable
local-only mode for a public deployment.

Before handing over a fresh installation, verify that `/v1/health` returns
`ok: true` and `database: "ok"`, and that `/v1/setup` returns
`connection.encrypted: true` over the public HTTPS domain. The owner then opens
the web page to create the first administrator account.

The Railway deployment follows the fork's `codex/railway-deploy` branch.
Merge that branch into `main` and update Railway's source branch when desired.
