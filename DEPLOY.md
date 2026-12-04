# Deploying to Dokploy

The repo ships a production `docker-compose.yml` with two services:

| Service  | Image                         | Port | Notes                               |
| -------- | ----------------------------- | ---- | ----------------------------------- |
| `web`    | Next.js standalone on Node 24 | 3000 | Static UI + pages                   |
| `server` | Bun                           | 4000 | REST (`/api/*`) + WebSocket (`/ws`) |

There is no database: rooms and games live in the server's memory. On shutdown the server saves
them to a file on the `rooms` volume and loads them back on boot, so deploys don't end games.

The recommended setup serves **both services on one domain**: Traefik sends `/api` and `/ws` to the
server and everything else to the web app. That way there's no CORS setup, and nothing gets baked
into the web build.

## 1. Push the repo

Push this repository to GitHub, GitLab, Gitea or Bitbucket (whichever provider is connected to Dokploy).

## 2. Create the Compose service

1. In Dokploy, open (or create) a project → **Create Service** → **Compose**.
2. **General → Provider**: pick your Git provider, repository and branch.
3. **Compose Path**: `./docker-compose.yml` (compose type: _Docker Compose_).
4. Click **Deploy** once to build both images.

## 3. Point DNS

Create an `A` record for your domain (e.g. `yunoh.example.com`) pointing at the Dokploy server's IP.

## 4. Add domains

In the service's **Domains** tab, add three domains with the **same host**:

| Service name | Host                | Path   | Container port | HTTPS             |
| ------------ | ------------------- | ------ | -------------- | ----------------- |
| `web`        | `yunoh.example.com` | `/`    | `3000`         | on, Let's Encrypt |
| `server`     | `yunoh.example.com` | `/api` | `4000`         | on, Let's Encrypt |
| `server`     | `yunoh.example.com` | `/ws`  | `4000`         | on, Let's Encrypt |

Leave **Strip Path** off: the server expects the `/api` and `/ws` prefixes. Traefik gives longer path
rules priority, so `/api` and `/ws` beat the web app's `/` catch-all.

Then **Redeploy** so Dokploy applies the routing labels.

## 5. Verify

- `https://yunoh.example.com/api/health` → `{"ok":true}`
- Open the site on two devices (or two browsers), create a private room, share the invite link and
  play a round. Tap anywhere once on each device so the browser allows the music and sounds.

## Alternative: separate subdomains

If you'd rather use e.g. `yunoh.example.com` (web) and `api.yunoh.example.com` (server):

1. In **Environment**, set:

   ```env
   NEXT_PUBLIC_SERVER_URL=https://api.yunoh.example.com
   CORS_ORIGIN=https://yunoh.example.com
   ```

   `NEXT_PUBLIC_SERVER_URL` is a **build argument**: changing it requires a redeploy (rebuild).

2. Add the `web` domain on `/` → port 3000 and the `server` domain on `/` → port 4000.

## Operational notes

- **Don't scale `server` beyond one replica.** Live rooms are held in memory, so players on
  different replicas couldn't see each other.
- **Deploys keep games going.** On `SIGTERM` the server writes every live room (players, hands,
  scores, chat, clocks) to `/app/data/rooms.json` on the `rooms` volume. The new container restores
  them before it accepts connections. Players see "Reconnecting…" for a few seconds and land back
  in their seat. Clocks resume with the time they had left, and for 30 seconds after a restart nobody
  gets the short "away" turn while browsers reconnect. Anyone who doesn't come back within 5 minutes
  loses their seat, as with any dropped connection.
  - The save is read once and then deleted, and it's ignored if it's older than 5 minutes or from an
    incompatible version (`SAVE_VERSION` in `apps/server/src/persist.ts`, bumped when the saved
    shape changes). In those cases the rooms are gone, as before.
  - A crash or `docker kill` (no `SIGTERM`) still loses the rooms.
- **WebSockets**: Traefik (Dokploy's proxy) passes them through with no extra setup. If you put
  another proxy or CDN in front, make sure it allows WebSocket upgrades on `/ws` and doesn't time out
  idle connections too quickly.
- **Custom buzzer sound**: put a recording at `apps/web/public/sounds/yunoh.mp3` and redeploy; it
  replaces the synthesized "YUNOH!" voice.
- **Run the production stack locally**: `docker compose up --build`, then add a reverse proxy, or
  temporarily publish the ports and set `NEXT_PUBLIC_SERVER_URL=http://localhost:4000`.
