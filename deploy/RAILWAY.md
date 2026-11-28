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

## HTTPS and the trust boundary

Railway terminates public TLS and forwards HTTP to the application. Its
[networking specification](https://docs.railway.com/networking/public-networking/specs-and-limits)
defines `X-Forwarded-Proto: https` and `X-Real-IP`. Railway's
[support response](https://station.railway.com/questions/supported-proxy-trust-configuration-for-198549e9)
explains that proxy peers are not a stable allowlist and forwarding headers are
not signed. The trust boundary is the project/environment, not a guessed CIDR.

An explicit Railway ingress mode is available, **disabled by default**. Before
enabling it, verify the environment contains only this application and trusted
supporting services (in this deployment, its dedicated PostgreSQL). Neither
service may have a public TCP proxy. Keep unrelated applications in other
projects/environments. Do not add untrusted workloads to this environment.

Only after the owner accepts this environment trust boundary, set:

```dotenv
RSC_BRAIN_RAILWAY_INGRESS=1
RSC_BRAIN_TRUSTED_PROXIES=
```

The mode requires Railway runtime metadata and the provider's
`RAILWAY_PUBLIC_DOMAIN`. It requires matching Host and X-Forwarded-Host values,
exactly `X-Forwarded-Proto: https`, and one valid numeric `X-Real-IP`. It does not
parse a hop count from X-Forwarded-For. A malformed envelope fails closed and
never falls back to treating the caller as local. Login/session behavior is
unchanged; HTTPS sessions receive Secure cookies. Local-only, companion mode,
and a separate trusted-proxy IP list cannot be combined with this mode.

These checks validate the envelope, **they do not authenticate the edge**.
Any process able to connect directly from the same environment can forge the
headers. Treat compromise of another service in this environment as compromise
of the ingress boundary. If this is outside your threat model, use an
authenticated ingress/tunnel, or deploy the original Compose stack with a
controlled Caddy proxy; do not enable this mode.

The earlier observed-IP allowlist is only a temporary diagnostic configuration;
it fails when Railway rotates edge peers and is not a supported permanent fix.

Before handing over a fresh installation, verify that `/v1/health` returns
`ok: true` and `database: "ok"`, and that `/v1/setup` returns
`connection.encrypted: true` over the public HTTPS domain. The owner then opens
the web page to create the first administrator account.

The Railway deployment follows the fork's `codex/railway-deploy` branch.
Merge that branch into `main` and update Railway's source branch when desired.
