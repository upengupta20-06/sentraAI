# Putting SentraAI online

SentraAI runs as one Node.js process that serves both the API and the web app. It also needs a MongoDB database.

## Settings

Copy `backend/.env.example` to `backend/.env`, or enter the same names in your hosting platform.

| Name | Needed | What to enter |
| --- | --- | --- |
| `JWT_SECRET` | Yes | A random string of at least 32 characters |
| `MONGO_URI` | Yes | Your MongoDB connection string. Docker Compose sets it for you |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First start | Creates the first admin, who then chooses a new password |
| `PUBLIC_URL` | Yes | The address people use, such as `https://support.example.com` |
| `TRUST_PROXY` | Usually | `1` behind one proxy, which covers most platforms |
| `OPENAI_API_KEY` | No | Turns on AI analysis, drafts and summaries |

Generate a `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## Option 1: your own server with Docker

This starts the app and a MongoDB that only the app can reach.

```bash
docker compose up -d --build
```

The app listens on port 5000. Set `APP_PORT` to use another one.

Put a web server with HTTPS in front of it. With [Caddy](https://caddyserver.com), this is the whole `Caddyfile`, and certificates are automatic:

```text
support.example.com {
    reverse_proxy localhost:5000
}
```

Then set `PUBLIC_URL=https://support.example.com` and `TRUST_PROXY=1`, and run the command above again. Block port 5000 in your firewall, so that people can only come in through HTTPS.

## Option 2: a Node.js hosting platform

Use this with a hosted database such as [MongoDB Atlas](https://www.mongodb.com/atlas). In Atlas, allow connections from your host.

| Setting | Value |
| --- | --- |
| Build command | `npm run setup && npm run build` |
| Start command | `npm start` |
| Node.js version | 22.12 or newer |
| Health check | `/api/ready` |

Also set `NODE_ENV=production`. The platform has to support WebSockets for live updates to arrive instantly. It must also keep the process running: deadline checks stop on plans that put idle apps to sleep.

## Check it works

1. Open `/api/ready`. It should answer `{"status":"ready"}`.
2. Sign in at `/login` with the first admin and choose a new password.
3. Remove `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the settings.
4. Enter your company name under **Rules and settings**.
5. Send a test complaint from the home page. It should appear in the queue without a reload, and the sidebar should say "Live updates on".

## Good to know

- **Email isn't sent.** Customers read replies on the tracking page. New staff get their temporary password from an admin, not by email.
- **Personal data:** the database holds names, email addresses and complaint texts. An admin can delete a complaint for good from its page. With an OpenAI key set, complaint texts are sent to OpenAI for analysis, and customer names too when drafting replies. Mention this in your privacy notice.
- **Backups:** Atlas offers them on paid plans. With Docker Compose, this writes one to the current folder:

  ```bash
  docker compose exec -T mongo mongodump --archive --gzip --db sentraai > sentraai-backup.gz
  ```

- **Run one copy of the app.** Live updates and request limits are kept in memory, so several copies side by side would need a shared store such as Redis first.
- **Updating:** get the new version, then run the Docker command or your platform's build again. Changing `JWT_SECRET` signs everyone out.

## If something is wrong

| What you see | Likely cause |
| --- | --- |
| The app stops with a `JWT_SECRET` message | It is missing or shorter than 32 characters |
| "The database is not reachable" | Check `MONGO_URI`, and the allowed addresses in Atlas |
| "This request came from another website" | `PUBLIC_URL` doesn't match the address in the browser |
| The sidebar stays on "Reconnecting…" | The proxy or platform blocks WebSockets, or `PUBLIC_URL` is wrong |
| Everyone shares one request limit | `TRUST_PROXY` is 0 behind a proxy |
