# Setting up LeLibrary

LeLibrary turns the downloads in your debrid account into a clean library for
Stremio and Nuvio. You need one debrid account (TorBox, Real-Debrid, AllDebrid,
Premiumize, Debrid-Link or Offcloud) or an Easynews account for Usenet streams,
and a free TMDB API key. Nothing else is required to start.

There are three ways in:

- **Hosted**: use [lelibrary.uk/configure](https://lelibrary.uk/configure) and
  let the site host the setup for you.
- **Self-hosted**: run the Docker image on your own machine or server.
- **Moving an existing setup**: open it by its link and edit it. An older
  (pre-5.5) setup cannot be imported; create a new one instead.

Every setup ends with one thing: an install link. Keep it.

---

## Hosted setup

1. Open [lelibrary.uk/configure](https://lelibrary.uk/configure).
2. Pick how much you want to set up now. You can move up a level later
   without reinstalling (see [Editing a setup](#editing-a-setup)).
   - **Quick Look** (about 2 minutes): your library, posters, a Nuvio badge
     pack and the stream style, on one page.
   - **Settle In** (about 5 minutes): Quick Look plus Home rows, playback
     filters, search options, extra stream sources and Nuvio playback
     settings, on four short pages.
   - **Move In** (about 10 minutes): everything, including collections and
     folders, Quick Packs and a one-click push to Nuvio, on five pages.
   The [guide](https://lelibrary.uk/guide) has a short video walkthrough of
   each level.
3. Turn on your debrid service and paste its key. The page checks it before
   you continue.
4. Add your TMDB key. Matching, posters, search and Nuvio's detail pages all
   depend on it. TVDB and OMDb keys are optional.
5. Choose a setup password (at least 8 characters). It only protects editing;
   installing never asks for it.
6. Press **Create my manifest** (Quick Look) or **Create my setup** (Settle In
   and Move In).

### Settle In and Move In, page by page

- **Connect**: pick Nuvio or Stremio and sign in (optional, but it lets
  LeLibrary push your Home rows and collections for you) and name the setup.
- **Setup**: one page of sections. Each starts closed and shows a one-line
  summary of what you picked; open only what you want to change.
  - **API keys**: your debrid keys (Library providers), then TMDB (required),
    TVDB, OMDb and MDBList (Metadata and lists). Once an MDBList key is
    checked, the card shows which MDBList account it belongs to.
  - **Integrations** (optional): Simkl, and AniList by public username or a
    connect for private lists. Each adds its personal rows (Up Next, Watching,
    Plan to Watch and more) to the Home rows and folder pickers.
  - **Watch history** (optional): appears once the setup has something to
    read history from. See [Watch history](#watch-history).
  - **Streams**: playback filters (presets such as Best quality or Save
    space, resolutions you can tap and reorder, size limits, codec, HDR and
    audio sets) and one ordered source list. The **Stream settings** sheet has
    Sources, Accounts and Rules tabs: sources, indexer boxes and your own
    addons all keep a visible place in the play order. The **All, Public,
    Community and Usenet** pills filter both lists and show counts. Easynews+
    and Easynews++ are Usenet sources that need no debrid provider: turning one
    on without a saved login opens Accounts, and saving the login turns the
    source on automatically. The addon URLs are built on the server.
  - **Search**: see [Search options](#search-options).
  - **Posters**: poster style and rating badges.
  - **Formatting**: Nuvio badge pack and how streams are written.
  - **Preferences**: language, library order, Main Metadata, hide anime,
    TorBox sources, stream notices, library row names and Nuvio playback.
- **Home rows** (Move In: **Home**): starts empty. Press **Add rows** to pick
  what goes on your Home screen (full screen on a phone), then drag to order.
  The **Home presets** menu adds a ready-made set in one click: **LeLibrary
  Special** (your core library shelves), Essentials, Movie night, Binge TV,
  Family, Anime & animation or Streaming picks. Each entry shows how many rows
  it will add. Presets append to what you already have, skip rows that are
  already there, and work on both Nuvio and Stremio.
- **Collections** (Move In only): Quick Packs, twelve themed **Presets** built
  from TMDB, and your own folders. Presets make Nuvio Home rows, so they are
  offered only when the setup is for Nuvio. On Nuvio your collections always sit
  above your Home rows, in the order of this page. Folders can be reordered by
  dragging or with the up and down buttons, which also work on a phone.
  **LeLibrary Movie Collections** (franchise folders built from the films you
  own) is a card here too: move it, rename it or remove it. Its folders are
  made for you, so they cannot be edited.
- **Protect**: your password, then **Create my setup**.

### When it is created

Quick Look's finish screen has **Open in Stremio** (installs in one click),
**Copy for StreamUp** (between Stremio and Nuvio; paste the StreamUp link into
StreamUp) and **Copy for Nuvio** (paste it into Nuvio's addons), plus copy
buttons for other apps (STRMR, Fusion, Vidi, WuPlay). **Check my install**
reads the manifest and one catalogue page and tells you whether the link works
and how many catalogues it has. See [StreamUp (sUP)](STREAMUP.md) for how the
StreamUp install, collections and folder artwork work.

Settle In and Move In show a short "Creating your setup" screen, then a
**Ready** page:

- **Push to Nuvio** (or Stremio) sends your Home rows and collections to the
  account you signed in with. It says which account (**Pushing to ...**);
  press **Not you?** to sign in with another.
- **Add to Stremio** opens the install link in Stremio or copies it.
- **StreamUp** copies the StreamUp install link (between Stremio and Jellyfin).
  It uses the same setup in folder form inside StreamUp; see
  [StreamUp (sUP)](STREAMUP.md).
- **Jellyfin** holds the plugin repository link.
- **More players** holds the other apps, sharing (Move In) and **Manual
  setup**: the install link, the collections file, **Clear cached data** and
  **Revoke and regenerate** (see [If your install link leaks](#if-your-install-link-leaks)).

Every level gives you:

- the **install link**, which looks like
  `https://lelibrary.uk/{setup-id}.{secret}/manifest.json`
- the **setup id** and the **edit link** (`https://lelibrary.uk/{setup-id}`)

Keep the install link and your password. The install link is what Stremio and
Nuvio read. It needs no password, which is why it must stay private: anyone
holding it can watch from your library. There is no account, no email and no
recovery. If you lose both, you start a new setup.

---

## Editing a setup

1. Open your edit link, `https://lelibrary.uk/{setup-id}`. A box asks for your
   password, with the setup id already filled in.
2. Enter the password. The same page you created the setup on opens, with
   every key, choice, Home row and collection already filled in. Saved keys
   arrive filled in but hidden; edit one only if you want to replace it.
3. Change anything and press **Save** (in the bar along the top, or on the
   last page). Only what you changed is sent, and your install link stays
   exactly the same, so nothing needs reinstalling.

For integrations that call the setup API directly: unlock first and send the
returned edit session as a bearer token for editor operations. A password or
install link sent directly to an edit endpoint is no longer accepted.

The **Settings** tab on that page also lets you:

- **Switch level**, for example from Quick Look up to Move In. The switch is
  staged and only happens when you save (a **Save changes** bar appears right
  there); the setup keeps the same id and install link.
- copy your install link again, or **Regenerate link** if it leaked,
- **Download settings backup**,
- **Clear my edits** to throw away unsaved changes,
- **Delete** the setup.

Settle In and Move In setups can push again to Nuvio from the same page after
a save.

### Preview

The **Preview** tab on the edit page shows what your player will show, using
what is saved now: on Nuvio your collections first, then your Home rows in
order, with real posters; tap a collection to see its folders and a folder to
see what is inside it. Switch to **Stremio** to see its board rows instead.
Preview only reads: it never pushes or saves anything. If you have unsaved
changes, save first to see them.

### Your library

Once a setup is unlocked, the edit page has a **Library** tab. It
shows what LeLibrary found in your debrid account (or WebDAV server) and how it
matched each file:

- The top of the tab shows your library at a glance: how much is in your
  cloud, how many titles are in 4K and in HDR or Dolby Vision, how many
  arrived this week, and posters of the newest.
- **Need attention** lists files that could not be matched, with the reason.
  Press **Fix** to pick the right film or show (search by title, TMDB id or IMDb
  id; for a show you can pick the season or episode). **Ignore** hides a file
  that is not a film or show at all. Both can be undone.
- **Try matching again** retries everything that failed.
- A fix you make here also helps other people: once two or more libraries agree
  on the same fix for the exact same release, LeLibrary uses it for others whose
  matching failed. One person's fix never spreads on its own.

Box sets are split automatically: a folder holding several films (a complete
Fast and Furious collection, a director's films) shows up as one entry per film,
each playing its own file. Miniseries split into parts (Part 1, Part 2) become
episodes. Nothing in your account is moved or copied.

New downloads usually appear within about 30 seconds while you are using the
addon, and within a few minutes otherwise.

---

## More options worth knowing

- **Rename your library rows.** Call "My Movies" whatever you like. On Quick
  Look this is under **Your library rows** in step 1, where you can also hide
  a row you do not want. On Settle In and Move In it is under **Library row
  names** in Setup > Preferences (visibility there comes from your Home rows).
- **Language.** Quick Look has the metadata language under **More library
  options**; Settle In and Move In have it in Setup > Preferences.
- **Choose your TorBox sources.** By default your library holds everything in
  your TorBox account: torrents, usenet and web downloads. Untick any of them
  to leave them out of My Movies, My Shows, collections and search, for
  example to keep only the NZBs you add yourself. Quick Look has it under
  **More library options**; Settle In and Move In have it in Setup >
  Preferences. At least one stays on. Your TorBox account itself is not changed.
- **Add your own stream addon** (Settle In and Move In, Setup > Streams). Paste
  the link to any Stremio stream addon you use, such as StreamNZB or your own
  AIOStreams, up to three. It joins the stream source list and follows your
  order. The link is stored sealed with your keys and is never shown again;
  remove it and add it again to change it. The hosted site only reaches public
  HTTPS addons.
- **Your genres rows** (Settle In and Move In). In **Add rows**, the **Your
  genres**, **Your themes** and **Your world cinema** groups have a row per
  genre, theme (Zombies, Heists, Time Travel...) and world cinema (Anime,
  K-Drama...), made only from what you own. Use them as Home rows or in a
  folder. On Move In the LeLibrary Hub also has a **Genres** folder: it shows
  a tab for every genre you own at least 10 titles of, most-owned first, and
  is updated each time you push.
  Genres are looked up once per title in the background, so on a big library
  the rows fill in over the first hour. They need the library database
  (always on the hosted site; self-hosters need Postgres).
- **Settings backup.** On your setup's edit page, **Download settings backup**
  saves the setup's settings to a file. Keys, your password and player logins
  are never included. On the setup page, **Start from a settings backup** fills
  in a brand-new setup from that file: you add your own keys and password and
  get a new install link. Handy for setting someone else in your home up the
  same way.

---

## Search options

Settle In and Move In have a **Search** section on the Setup page. It decides
which LeLibrary rows appear when you search in Nuvio or Stremio. Everything is
plain TMDB search; nothing here uses AI.

- **Include LeLibrary in search**: turn it off to search with your other
  addons only.
- **What to search**: TMDB and your library (separate rows), only your
  library, or only TMDB.
- **Order results by**: best match, most popular, newest first or highest
  rated (titles with only a few votes sit below properly rated ones).
- **Hide little-known results**: leaves out titles hardly anyone has rated. A
  title you type in full always shows.
- **Anime in its own row**: anime gets its own row and leaves the Series row.
  Not available while **Hide anime** is on.
- **Similar titles row**: search a title and get a row of titles people who
  liked it also watched. It only appears when your search clearly names one
  title.
- **People row**: search an actor ("tom hanks") and get their films and shows.
  It only appears when your search spells the person's name.
- **Search your collections** (off by default): adds a row for the films in
  your LeLibrary Collections. They are already in My Movies, so they can show
  twice.
- **Rename rows**: change what any of these rows is called in your player.

After saving, reinstall the addon in Stremio, or push again to Nuvio, so the
player picks up the new rows.

---

## Watch history

Settle In and Move In show a **Watch history** section on the Setup page,
right under Integrations, as soon as your setup has somewhere to read what you
watched from:

- **Nuvio**: your Nuvio sign-in on the Connect page. This is the best source:
  it covers every device, every profile and every stream source, including
  other addons. LeLibrary reads the profile your setup pushes to.
- **Simkl** or **AniList**: when connected under Integrations.
- **MDBList**: only when you added an MDBList key. It is off until you switch
  it on, because every read spends your own MDBList daily allowance (shared
  with your other apps). LeLibrary only reads it again when MDBList says
  something changed.

For each service you get two switches:

- **History** reads what you finished and what you are part way through. It
  fills two rows you can add in Home rows (or use in a folder), under "Watch
  history": **Continue Watching** (films and shows you started) and **Up
  Next** (the next episode of shows you are watching, once it has aired).
- **Sync** (Simkl, MDBList and AniList, off by default) copies what you
  finish in Nuvio to that service, about every 30 minutes while your setup is
  in use, with the real date you watched it. It starts from the moment you
  switch it on: older history is not copied. Nothing is ever sent twice.
  AniList only gets anime it can match to exactly one AniList entry. Simkl
  needs the new Simkl sign-in (see below).

**Hide watched** (off by default) leaves out films you have watched and shows
you are caught up on, in your library rows, discovery rows, Hub shelves and
collections. Search and your own lists (Completed, Continue Watching and so
on) still show everything. A page can come back a little shorter than usual
when titles on it are hidden.

LeLibrary never scrobbles while you watch. Nuvio does that itself: in the
Nuvio app, sign in to Simkl, MDBList or Trakt, and Nuvio marks what you watch
as you watch it. That way nothing is marked twice.

### Reconnect Simkl

Simkl changed how apps sign in. Connections made before LeLibrary 6 keep
working for now, and the Simkl card says "Reconnect Simkl to keep it working
after 2027". To move over, open Integrations, press **Disconnect** on Simkl,
then **Connect** again and approve LeLibrary on simkl.com. Your Simkl rows
come back straight away, and Sync to Simkl only works after this.

---

## If your install link leaks

Anyone with your install link can watch from your library. If you shared it
by mistake, make a new one:

1. Open your edit link and unlock it, or use the Ready page right after
   creating a setup.
2. Press **Regenerate link** (Settings tab, or at the bottom of **Manual
   setup**) and confirm.
3. The old link stops working straight away. Your settings, keys, password and
   edit link stay exactly the same.
4. Add the new link to every device you watch on. For Nuvio, press **Push to
   Nuvio again** and it picks up the new link itself.

---

## Self-hosted setup

You need Docker with the Compose plugin. LeLibrary runs from the published
image (`ghcr.io/lelibrary/lelibrary`); you never build anything.

> The image moved from `ghcr.io/leleasley/lelibrary` when the project moved to
> its own GitHub organisation. GitHub does not redirect container images, so an
> existing `compose.yml` keeps pulling the old name: it still works, but it
> stops receiving new versions. Change the `image:` line once.

### 1. Make a folder and a `.env`

```bash
mkdir -p /opt/lelibrary && cd /opt/lelibrary
```

Create `.env` in that folder with your secrets (then `chmod 600 .env`):

```bash
# A strong password for the bundled Postgres.
DB_PASSWORD=change-me-to-something-long
# Seals saved keys. Generate with: openssl rand -hex 32
CONFIG_SECRET=
# Unlocks the self-host features. Generate with: openssl rand -hex 32
SELFHOST_CONFIGS_SECRET=
```

Every other option is listed, with an explanation, in
[`.env.example`](.env.example). Add any you want to the same `.env`.

### 2. Create `compose.yml`

Save this as `compose.yml` next to `.env`. It is the same file as
[`compose.example.yml`](compose.example.yml).

```yaml
services:
  lelibrary:
    image: ghcr.io/lelibrary/lelibrary:latest
    container_name: lelibrary
    restart: unless-stopped
    # Secrets and any extra option from .env.example live in .env next to
    # this file (chmod 600). The lines under `environment:` win over it.
    env_file:
      - .env
    environment:
      - TZ=Europe/London
      - PORT=7860
      # Seals every saved setup's keys. Generate once with `openssl rand -hex 32`
      # and keep it safe: losing it makes saved setups unreadable.
      - CONFIG_SECRET=${CONFIG_SECRET}
      # Unlocks the self-host features, including the saved-setups list.
      - SELFHOST_CONFIGS_SECRET=${SELFHOST_CONFIGS_SECRET}
      # Library index + saved setups. Remove to run without a database.
      # Recommended: use a normal login instead of the superuser, see SETUP.md
      # (lelibrary_app with ${DB_APP_PASSWORD}).
      - DATABASE_URL=postgres://lelibrary:${DB_PASSWORD}@postgres:5432/lelibrary
      - REDIS_HOST=redis
      - REDIS_PORT=6379
      # Optional. Hide the saved-setups list on an instance shared with others.
      # - SELFHOST_LIST_SETUPS=off
      # Optional. Let "Add your own addon" reach your own network (StreamNZB on
      # the LAN or Tailscale). Never on an instance other people use.
      # - CUSTOM_ADDONS_ALLOW_PRIVATE=on
      # Optional. Stream sources your server cannot reach (for example if
      # Torrentio blocks its IP): shown as unavailable and skipped.
      # - STREAM_ADDONS_UNAVAILABLE=torrentio
      # Only for a LAN address (192.168.x.x, .local, a Docker service name).
      # A public address needs no flag. Applies to the WebDAV, AltMount,
      # NZBDav and StremThru Newz tiles.
      # - WEBDAV_ALLOW_PRIVATE=on
      # Minutes between WebDAV scans (default 15, minimum 5).
      # - WEBDAV_SCAN_MINUTES=15
    volumes:
      # Keeps the generated setup key if CONFIG_SECRET is left empty.
      - lelibrary_data:/data
    ports:
      - 7860:7860 # Remove if a reverse proxy on the same network serves it
    mem_limit: 1g
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:7860/health"]
      interval: 60s
      timeout: 5s
      retries: 3
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
    # networks:
    #   - default
    #   - proxy

  postgres:
    image: postgres:16-alpine
    container_name: lelibrary-db
    restart: unless-stopped
    environment:
      - POSTGRES_USER=lelibrary
      - POSTGRES_PASSWORD=${DB_PASSWORD}
      - POSTGRES_DB=lelibrary
    volumes:
      - postgres_data:/var/lib/postgresql/data
    mem_limit: 512m
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U lelibrary -d lelibrary"]
      interval: 30s
      timeout: 5s
      retries: 5
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
    # No ports: only LeLibrary talks to the database.

  redis:
    image: redis:7-alpine
    container_name: lelibrary-redis
    restart: unless-stopped
    # Cache only, capped. Safe to empty at any time; setups live in Postgres.
    command: redis-server --save 60 1 --loglevel warning --maxmemory 512mb --maxmemory-policy allkeys-lfu
    volumes:
      - redis_data:/data
    mem_limit: 768m
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 30s
      timeout: 3s
      retries: 3
    logging:
      driver: json-file
      options:
        max-size: "10m"
        max-file: "3"
    # No ports: only LeLibrary talks to the cache.

volumes:
  lelibrary_data:
  postgres_data:
  redis_data:

# Using a reverse proxy (Caddy, Traefik, Nginx Proxy Manager) on a shared
# Docker network? Uncomment this and the `networks:` block under lelibrary.
# networks:
#   proxy:
#     external: true
```

### 3. Start it

```bash
docker compose up -d
docker compose logs -f lelibrary   # Ctrl+C to stop watching
```

Open `http://your-server:7860/configure` and use the same steps as the hosted
setup.

**Stremio needs HTTPS** for an addon on another device (a TV, a phone). Put
LeLibrary behind your reverse proxy with a domain: uncomment the `networks`
blocks, remove the `ports` line, and point the proxy at `lelibrary:7860`. With
Caddy that is one site block:

```
lelibrary.example.com {
  reverse_proxy lelibrary:7860
}
```

Install links then use your domain automatically.

To update: `docker compose pull && docker compose up -d`.

### 4. What each container does

- `lelibrary`: the addon, setup pages and API.
- `postgres`: the library index and the saved setups.
- `redis`: cache only. It can be emptied without losing setups.

Only the app port is published. Postgres and Redis stay on the Compose network.

### 5. Keep these safe

- `.env`, especially `CONFIG_SECRET` and `SELFHOST_CONFIGS_SECRET`.
- The `lelibrary_data` volume (holds the generated setup key when
  `CONFIG_SECRET` is unset).
- The `postgres_data` volume (holds the setups).
- Each setup's install link and password.

Backups: `docker compose exec postgres pg_dump -U lelibrary lelibrary > backup.sql`
plus a copy of `.env`. Restoring the same `.env` and database restores every
setup.

### 6. Optional: run the database as a normal login (recommended)

Out of the box the Postgres image makes `lelibrary` a database **superuser**,
and LeLibrary logs in with it. Everything LeLibrary sends to the database is
parameterised, but a separate login with only the rights it needs is good
practice: if anything ever went wrong, a normal login cannot create users,
read other databases or run commands on the server.

1. Back up first (see above).
2. Add a long random password to `.env`:

   ```bash
   echo "DB_APP_PASSWORD=$(openssl rand -hex 32)" >> .env
   ```

3. Download
   [`selfhost/postgres-app-role.sql`](https://github.com/LeLibrary/LeLibrary/blob/main/selfhost/postgres-app-role.sql)
   next to your `compose.yml` and run it once. It creates the login
   `lelibrary_app` and hands it the LeLibrary database and tables. It is safe to
   run again and deletes nothing.

   ```bash
   set -a; . ./.env; set +a
   docker compose exec -T -e DB_APP_PASSWORD postgres \
     psql -v ON_ERROR_STOP=1 -U lelibrary -d lelibrary < postgres-app-role.sql
   ```

4. In `compose.yml`, change LeLibrary's `DATABASE_URL` line to use the new
   login, then restart:

   ```yaml
         - DATABASE_URL=postgres://lelibrary_app:${DB_APP_PASSWORD}@postgres:5432/lelibrary
   ```

   ```bash
   docker compose up -d
   ```

Keep `DB_PASSWORD` too: it is still the admin login for backups and upgrades
(`pg_dump -U lelibrary` keeps working). To undo, put the old `DATABASE_URL`
line back and restart.

---

## Debrid-Link

Debrid-Link is a debrid service: its seedbox holds your torrents and its
downloader generates links for supported file hosts. Both are listed in your
library: torrents as they arrive, and every unlocked downloader link as a
single file. There is no Usenet side. A downloader link whose CDN URL expired
is renewed automatically when you play it.

1. If you do not have an account, create one at
   <https://debrid-link.com/id/bQvFn>. Then open
   <https://debrid-link.com/webapp/apikey> and copy the **private API key**.
2. In the setup, open **Services**, click the **Debrid-Link** tile, paste the
   key and press **Check connection**.

LeLibrary lists every torrent in your seedbox that has finished downloading.
Each one becomes My Movies or My Series like a TorBox or Real-Debrid library,
with the same matching, fixes, collections and Home rows. Playback sends the
player Debrid-Link's own CDN link, so video does not pass through this server.

Notes:

- A torrent that is still downloading, paused or verifying stays out of the
  library until it finishes.
- The **Knaben** stream addon can resolve a selected search result through
  Debrid-Link: it adds the magnet to the seedbox only after you pick it, then
  waits for the file and plays it.
- **Torrentio** and **Comet** accept the key too, so Trending and Popular
  streams can be filtered and played through Debrid-Link.
- Debrid-Link does not expose a public status page; the status page checks its
  public API instead.

---

## Offcloud

Offcloud is a cloud download manager: its cloud history holds finished
torrents, magnets and links from supported file hosts. That
history is the library.

1. Sign in and open <https://offcloud.com/#/account>. Copy the **API key**.
2. In the setup, open **Services**, click the **Offcloud** tile, paste the key
   and press **Check connection**.

Finished cloud downloads become My Movies or My Series like the other
providers. An item that is still downloading or has failed stays out of the
library until it is ready. Playback sends the player Offcloud's own delivery
link, so video does not pass through this server.

Notes:

- **Torrentio** and **Comet** accept the key, so Trending and Popular streams
  can be played through Offcloud.
- The **Knaben** stream addon can resolve a selected search result through
  Offcloud: a globally cached magnet reuses the instant cache, otherwise the
  magnet is added to your account only after you pick it and the library is
  polled until the files are ready.
- Offcloud has no public status page. The status page checks that its API is
  answering instead.

---

## Nuvio built-in Usenet (catalogue-only)

**Requires Nuvio 1.2.0-beta.4 or newer.** The feature is not in 1.1.x or the
earlier 1.2.0 betas. Once Nuvio 1.2.0 stable is out, that version is enough.

This mode is for people who want Nuvio's built-in Usenet source to do the
streaming, without a LeLibrary library or a debrid key. LeLibrary supplies
the catalogues and metadata only.

1. In Nuvio, open **Settings → Integrations → Usenet streaming**, enable
   **Search built-in indexers**, then add your NNTP provider and a Newznab
   indexer there. Those credentials stay on that device.
2. In the LeLibrary setup, open **Services**, click **Nuvio Builtin Usenet**
   and turn it on. You still need a TMDB key for the catalogues.
3. Create the setup in **Move In** and push the collections to Nuvio. Move In
   adds the **LeLibrary Specials** collection to the Collections step, where
   you can rename it, edit any folder and see it before the push. Quick Look
   and Settle In serve the discovery rows but do not publish collections, so
   the Specials card there links to Move In.

What you get: the discovery rows and a **LeLibrary Specials** collection with
New Releases, Top Rated, Genres, By Decade, World Cinema, Family Friendly and
Favourites. What you do not get: My Movies, My Shows, owned-first playback,
library-only folders or the usual LeLibrary streams.

The setup's Favourites are its own starred TMDB titles, filled directly from
TMDB instead of from a library.

**Security:** your NNTP provider and indexer logins stay in Nuvio, protected
on the device. They are never sent to LeLibrary. Indexers and providers see
your device's IP address, as Nuvio warns. LeLibrary only serves catalogue
metadata and never proxies the video.

This mode is Nuvio-only; Stremio has no built-in Usenet source.

---

## Your own WebDAV server

LeLibrary can read a WebDAV server as a library, next to (or instead of) a
debrid service: a NAS, `rclone serve webdav`, Nextcloud or Synology. Its videos
are matched and shown in My Movies and My Shows like a debrid library.

1. For a public address, no flag is needed. If the WebDAV server is on your
   own network (a private IP such as `192.168.x.x`, `.local`, or a Docker
   service name), add `WEBDAV_ALLOW_PRIVATE=on` to the `lelibrary` environment
   in `compose.yml`. Restart with `docker compose up -d`.
2. In the setup, open **Services**, click the **WebDAV** tile, fill in the
   address, username and password, and press **Check connection**.

Example addresses:

| Server | Address |
|---|---|
| zurg (Real-Debrid) | `http://zurg:9999/` (its own port, 9999 unless changed) |
| rclone `serve webdav` | `http://192.168.1.10:8080/` |
| Nextcloud | `https://cloud.example.com/remote.php/dav/files/USERNAME/` (use an app password if you have two-factor login) |
| Synology | `https://nas.local:5006/` |

Good to know:

- **Playback goes through this LeLibrary server.** Players cannot send a
  WebDAV password, so LeLibrary fetches the file and passes it on, with
  seeking. It uses this server's bandwidth.
- **New files show up in about half a minute** while you are using the library.
  LeLibrary asks the server for its folder list (never the contents), and reads
  a folder only when it is new or has moved, so adding one film costs one
  listing instead of re-reading the whole library. `LIBRARY_PROBE_INTERVAL`
  controls how often that check runs for a library opened in the last hour
  (seconds, default 30, minimum 10); a complete re-read happens every
  `WEBDAV_SCAN_MINUTES` as a safety net (default 15, minimum 5).
- Each folder that holds videos becomes one title; videos loose in a "Movies"
  style folder are one title each.
- **`WEBDAV_CONCURRENCY`** (default 3, up to 16) sets how many folders are read
  at once. A local server like zurg copes with 8 and the first scan is much
  quicker; raise it gently for a NAS.
- **Servers that show everything twice** (zurg also exposes a `__all__` folder
  mirroring every category) are read once: the real folders come first and the
  mirror only adds what they miss, so no title appears twice.
- **Plain `http://` is only accepted for servers on your own network.** Over
  the internet, use `https://`.
- **Only Basic login is supported** (every server above uses it). Apache
  setups that require Digest login are not.
- **Using TorBox, Premiumize, AllDebrid or Real-Debrid?** Add that service
  directly instead of its WebDAV: it plays straight from the service and is
  faster.
- **Running zurg, or rclone against Real-Debrid, for Jellyfin or Plex?** Keep
  it for those apps, but do not point LeLibrary at the mount. The films are the
  same ones in your Real-Debrid account, so add your Real-Debrid key instead:
  LeLibrary reads that library directly, needs no mount, and sends the player
  Real-Debrid's own links rather than a copy through this server. Zurg's own
  token is in its `config.yml` (`token:`), and it is the same private token as
  [real-debrid.com/apitoken](https://real-debrid.com/apitoken).
- **No Real-Debrid key, but a working zurg?** Then zurg's WebDAV address works
  as a normal WebDAV server here (port 9999 by default), as long as the account
  behind it is one you are allowed to read. It is slower than the key, because
  playback goes through this server instead of Real-Debrid directly.
- The address, username and password are sealed like your other keys. Opening
  the service again shows the address and username for the owner (the setup
  password is required); the password stays hidden, and typing a new one
  replaces it.

## Usenet streaming services (AltMount, NZBDav, StremThru Newz)

These are Usenet servers that keep your finished releases and serve them over
WebDAV. Each is its own tile under **Services**, next to the debrid services.
LeLibrary reads the library and streams playback through itself, exactly like
the WebDAV source above, so the server stays private and needs no public
address. Sonarr/Radarr keep sending it NZBs; your automation does not change.

No flag is needed for a public address. Add `WEBDAV_ALLOW_PRIVATE=on` only when
the address is a **LAN address** (a private IP such as `192.168.x.x`, `.local`,
or a Docker service name like `altmount`). There is no separate "turn WebDAV
on" switch any more: every service tile is available, and this is the only flag.

| Service | Address to enter | Credentials |
|---|---|---|
| **AltMount** | `http://altmount:8080/` (container), `http://host.docker.internal:8080/` (host), or `http://192.168.1.x:8080/` | **AltMount API key** (from its settings) plus its **username and password** (from its settings, not the admin login) |
| **NZBDav** | `http://nzbdav:3000/` or its LAN address | **NZBDav API key** (from its settings) plus its **username and password** (from its settings) |
| **StremThru Newz** | `http://stremthru:8080/` or its LAN address | **StremThru auth token** (`username:password`, or its base64 form) |

Each tile opens a form with exactly those fields, plus **Check connection**. The
result says how many release folders and top-level videos it found. Once added,
the tile reads **Added** (or **Saved** for a setup whose values are stored on
the server); click it again to change them, or use **Remove this service**.

The fields follow AIOStreams' service configuration. LeLibrary uses the same
service's library mount for playback, so it does not need the separate **Public
URL** field AIOStreams asks for: playback always streams through LeLibrary,
which keeps the tool private. The API key is **optional** for the library: add
it when you want the service's own stream search, and it stays sealed on the
server.

Notes:

- **AltMount** should use import strategy `NONE` (Configuration > Import): its
  library is then laid out as categories (`movies`, `tv`, ...) with one folder
  per release. Paste the WebDAV address AltMount shows (`.../webdav/`). `SYMLINK` and `STRM` write files for other apps and do not change
  that layout. Change the default `usenet` / `usenet` login to your own.
- **NZBDav** must have its media sharing enabled with a username and password.
- **StremThru Newz** needs its `newz` and `vault` features enabled. LeLibrary
  uses the `STREMTHRU_AUTH` credentials as the auth token.
- **One title per release folder.** A season pack is one title with its
  episodes inside, so season and episode matching works like a debrid pack.
  Folder names do the matching; fix a bad one on the Library page.
- **Playback goes through LeLibrary.** Players cannot send the service
  password, so LeLibrary fetches the file and passes it on, with seeking. For
  4K, the server's own prefetch setting matters most (AltMount:
  `streaming.max_prefetch`).
- **The first scan of a large library takes longer than a debrid listing**
  (one folder request per level, depth 8, up to 50,000 entries). Later scans are
  reused for `WEBDAV_SCAN_MINUTES` (default 15), and a shallow folder check
  notices a new release in about half a minute while the library is in use.
- If it does not connect: `WEBDAV_ALLOW_PRIVATE=on` is the usual answer for a
  LAN address, and `http://` is only accepted for a private server, so use
  `https://` over the internet.

## Nuvio playback (Settle In and Move In only)

Settle In and Move In include a **Nuvio playback** block in Setup >
Preferences. It appears only when the setup is going to Nuvio.

1. Turn on **Set these in Nuvio when I push**.
2. Choose Auto Stream Selection:
   - **Manual (choose stream)**: always show the source list.
   - **Auto-play first source**: play the first available source.
   - **Auto-play regex match**: play the first source whose text matches your
     pattern, for example `(2160p|4k|remux)`.
3. Optionally turn on **Auto-play next episode**.

### Keep watching the same batch

LeLibrary gives episodes from the same owned download a shared binge group.
In Nuvio TV's playback settings, enable **Prefer Binge Group** and **Auto-play
next episode**, then choose the English-dub batch for an episode. Nuvio can
use that group to find the next episode in the same download. **Reuse Binge
Groups** can also remember the group when you return to the show. Settings
and behavior may differ in other Nuvio clients and versions.

This is a preference, not a guarantee: if the matching episode is missing or
slow to arrive, Nuvio may fall back to another source depending on its settings
and playback path. Check the source and audio, especially when changing seasons
or downloads, and select manually when necessary. Restricting auto-play to
LeLibrary's streams does not distinguish two batches within LeLibrary.

Alternatively, **Auto-play regex match** can select text unique to the English
release in the displayed source text. Check that it matches each episode; a
filename label is not proof of the audio track, and a pattern that matches both
releases cannot distinguish them.

The values are written to the Nuvio profile you selected when you press the
setup's push button. Nuvio applies them on its next sync. If you leave the block
off, your existing Nuvio player settings are not touched.

Quick Look does not show this block because it has no Nuvio sign-in.

### Nuvio library (unreleased titles)

Settle In and Move In also include a **Nuvio library** block with an
**Unreleased content** choice:

- **Leave unchanged**: keep whatever your Nuvio profile already has.
- **Hide unreleased movies and shows**: hide titles that have not been released
  yet on Home, search and recommendations.
- **Show unreleased titles**: show upcoming titles as well.

The choice is written to the Nuvio profile you selected when you press the
setup's push button, and Nuvio applies it on its next sync. It is also available
from the edit page.

## StreamUp (sUP)

Use the **StreamUp** card on the finish screens (Quick Look: between Stremio
and Nuvio; Settle In/Move In: between Stremio and Jellyfin). It copies the
StreamUp install link, which ends in `/i/streamup/manifest.json`. Install only
that link in StreamUp — installing both the plain and StreamUp links can show
duplicate collection cards.

Your collections and folders appear in StreamUp as they do in Nuvio's
Collections view, with your folder covers. On StreamUp, each Hub folder gets
its own card on Home instead of being grouped under one LeLibrary card.
Catalogues that only back a folder (for example Short & Sweet and Long Watch
inside Short or Long) stay declared so the folder loads, but do not get their
own cards. The technical contract (endpoints, manifest and collections
shapes, artwork and verification steps) is in [STREAMUP.md](STREAMUP.md).

## Finding a setup again

### On the same browser

`/configure` keeps a short list of setups you created or unlocked there. Click
one to open its password page, or forget it from the list.

### On another device, or after clearing browser data

If the self-hoster set `SELFHOST_CONFIGS_SECRET`, the same page lists the 10
most recent setups saved on that instance. Only the name, tier, password flag
and dates are shown. The install link itself is never listed, because the
server cannot hand back the secret.

If the list is not available, paste any of these into the box under the tier
cards and press **Open**:

- the setup id: `123e4567-e89b-12d3-a456-426614174000`
- the edit link: `https://your-instance/123e4567-e89b-12d3-a456-426614174000`
- the install link: `https://your-instance/123e4567-....{secret}/manifest.json`

The pasted secret is discarded; only the setup id is used. You still need the
password to change anything.

### If the operator turned the list off

Setting `SELFHOST_LIST_SETUPS=off` hides the server list on a shared instance.
The paste box and each setup's own link keep working.

---

## Moving from an older version

Old configurations still work through their own install link. There is no
way to import an old setup or old account into a new one: that import was
closed in 5.9.5 for security reasons and removed in v6, and the old account
data has been deleted. To move to a current setup, create a new one with Quick
Look, Settle In or Move In and enter your keys again.

An older link that points at `/{token}/configure`, or an old account link
under `/accounts/...`, now opens the setup picker at `/configure`.

---

## Troubleshooting

**The saved setups section is missing.**
It only appears when `SELFHOST_CONFIGS_SECRET` is set and
`SELFHOST_LIST_SETUPS` is not `off`. Restart the container after changing
`.env`.

**I forgot the password.**
The password only gates editing and is stored hashed, so nobody can read it
back. On the hosted site you can set a new one, or have the setup deleted:

1. On the password prompt, choose **Forgot your password?** (or open `/reset`).
2. Enter your install link and one of the API keys saved in the setup (for
   example your TorBox or Real-Debrid key). Both are checked on the server and
   never sent to Discord. Someone who only has your install link cannot pass
   this step.
3. You get a request id. In the LeLibrary Discord server, run `/reset` and
   paste it. The request is reviewed by hand.
4. After approval the bot sends you a one-time code by direct message (allow
   DMs from server members). It arrives within about a minute and works for 15
   minutes, once.
5. Enter the code on the site and choose your own new password (or confirm the
   deletion). Every other signed-in editor is signed out. Your install link
   keeps working.

Nobody ever sends you a password, and you should never post your key, your
install link or the code in a channel. If the setup has no saved API key, or
this feature is not available on your instance, message us on Discord as a
direct message and we will delete the setup on request.

**My library is empty.**
Check the provider key and that the downloads exist on the provider. Use
**Clear cached data** (edit page, **More players** > **Manual setup**), then
reopen the addon in Stremio or Nuvio. The first index can take a few minutes
on a large account. The **Library** tab on the edit page shows anything that
could not be matched.

**Search returns nothing.**
Add a valid TMDB key to the setup. The native search catalogs only appear after
a TMDB key is saved. Also check that **Include LeLibrary in search** is on
(Setup > Search), then reinstall or push again.

**I shared my install link.**
See [If your install link leaks](#if-your-install-link-leaks).

**A title has no streams.**
Library rows use the private `torbox:` namespace and are answered by LeLibrary
only. Discovery and Main IDs rows use IMDb ids and can use external stream
addons installed in the same client.

**Nuvio's detail page looks basic.**
Nuvio builds production logos, collections, recommendations and clickable cast
itself. It needs a TMDB key in Nuvio's own settings on the active profile, and
bare IMDb ids (turn on **Use Main Metadata** in Setup > Preferences) rather than `torbox:`
ids.

**Setup storage is unavailable.**
The setup routes need Postgres. Check `DATABASE_URL`/`DB_PASSWORD` and that the
`postgres` container is healthy.

---

## Security notes

- Keys and sign-ins you type in before creating a setup are held only while
  the page is open, never in your browser's storage. After a reload, enter
  them again; your other choices are kept.
- Provider keys are never written to logs. Saved keys are sealed on the server,
  so a database dump is not readable on its own.
- The install link is a capability. Treat it like a password. Use **Regenerate
  link** if it leaks (see [If your install link leaks](#if-your-install-link-leaks)).
- The setup password is stored hashed and rate limited per IP and per setup.
- No tracking, no analytics and no advertising cookies.
