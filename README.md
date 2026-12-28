# Viewbox TV (TizenBrew module)

A TV front end for a streaming site on a Samsung Tizen TV that looks and works like **Jellyfin's TV layout** (measurements in `JELLYFIN_STYLE.md`):
- **Sidebar** — a left icon rail (profile, Home, Shows, Movies, Favourites, Search, Settings); press ← from the leftmost item of any screen to open it at the current section.
- **Home** — an Apple TV–style hero carousel (the site's featured titles; the selected one — in the extension, the one the mouse is on — plays its trailer while in view, OK pauses/plays it, ↓ for Watch / Pause), then Streaming Services (a page of shows per service), Continue Watching (from your watch history, 5–90 % watched), Next Up, New Episodes, then the site's latest / popular rows.
- **Favourites**, **Shows / Movies libraries** (poster grid, sort, endless scroll) and **Search** (on-screen letters, results by Shows / Movies).
- **Cards** — CAM / HD label; hold OK for a menu: play the trailer, or remove from Continue Watching / Favourites (with Undo).
- **Details** — full-screen backdrop with the title as artwork, Play / Resume, Play Trailer, Favourite, overview, the streaming services it's on and similar titles; for series, season tabs over a row of episodes (with TMDB: length and rating). Episodes can be marked as completed or not, one by one, all before one, or a season: hold OK (extension: the tick on the card, W, or right-click).
- **Player** — next episodes (or similar titles) as cards while paused, Jellyfin-style on-screen controls (timeline, ⏪ ⏯ ⏩ ⏭, subtitles, quality, mute), the next-episode countdown card and "Are you still watching?".
Movie pages no longer start playing on their own; Play does.

It is a [TizenBrew](https://github.com/reisxd/TizenBrew) *site modification* module. TizenBrew opens the module's launcher page, where you enter the site address once; the module is then injected into every page of that site. The site itself still handles login, lists and playback. The site must use the same page markup this module was built for (see PRD Appendix A in the parent repo) — on any other site the module stays inactive.

## Remote
| Key | Action |
|---|---|
| Arrows | Move focus. While playing: the first press shows the controls; on the timeline ←/→ seek ±10 s |
| Enter | Open / play the focused item. Hold it on a card: trailer / remove |
| Return (Back) | Hide the controls → leave playback → previous screen. On the countdown card: "Not now" |
| Play/Pause, ⏩ / ⏪ | Play/pause, ±10 s |
| Red | Autoplay on/off. On the start screen: change the site address |

## Build
`dist/main.js` is prebuilt and is what TizenBrew loads. It is built in the parent project, because `build.mjs` embeds `../content/player.js` (the countdown card / still-watching code shared with the Chrome extension):
```sh
cd tv && npm install && npm run build && npm test
```
Target: `chrome69`, for Tizen 5.5 (2020 TVs such as the TU8000).

## Publish (TizenBrew only loads public modules, via jsDelivr)
Published at **github.com/tibetegya/viewbox-tv** (contents of this folder at the repo root).
- **GitHub Pages** serves `docs/` (the launcher page) at `https://tibetegya.dev/viewbox-tv/` (the account's custom Pages domain), the `websiteURL` in `package.json`.
- Releases are tagged (`v0.2.0`, …); jsDelivr serves the module files from the repo.

## Install on the TV (one-time)
1. On the TV: Apps → press 1-2-3-4-5 on the remote → Developer mode **On**, Host PC IP = your computer's IP → restart the TV.
2. Install TizenBrew with the TizenBrew installer (see the TizenBrew README).
3. **Set Host PC IP back to `127.0.0.1`** (Apps → 1-2-3-4-5), then restart the TV. TizenBrew can only inject modules when Developer mode points at the TV itself — with any other IP the module never loads.
4. In TizenBrew, add the module `gh/tibetegya/viewbox-tv` (or pin a release, e.g. `gh/tibetegya/viewbox-tv@v0.2.3`) and launch "Viewbox TV".
5. First launch: select the address box, press Enter, type the site address (e.g. `example.com`), then **Open**. It's remembered; later launches open it after a 3-second start screen (press **Red** there to change it).
6. Open **Settings** (gear icon, top right — or **Sign in** when signed out) and choose **Sign in with your laptop or phone**: open the address it shows (or scan the QR code) on a device that's already signed in, and approve the code. Or type your VIP email/password. When the site is full it only lets VIPs in: Home says so and offers the same sign-in; a signed-out laptop gets the site's "servers are full" page too, so sign in there first (VIP Menu → VIP Sign In). Then add a **profile** (Settings → Profiles) with your list's sync code, or start fresh. Favourites stay empty until a profile is active.

## Profiles ("Who's watching?")
Each profile is tied to one of the site's **sync codes**, and its favourites and watch history (Continue Watching, Next Up, progress bars, new-episode badges) go with it.
- With 2+ profiles, the app opens on **Who's watching?**. Switch anytime with the avatar at the top right; manage profiles in Settings → Profiles.
- **Add Profile:** **Start fresh** (a new, empty sync code) or **Use existing sync code** (checked with the sync server first). Pick a colour; optionally set a 4-digit **PIN** (number keys or the on-screen pad).
- **Hold OK** on a profile to edit it (name, colour, PIN, sync code, delete).
- Switching uses the site's own sync: it saves pending changes to the old code first (if the sync server can't be reached, nothing changes), then loads the other code's lists and full watch history.
- Sync codes need a signed-in VIP account (Settings → Account).

## Casting (standalone app + the viewbox-ext Chrome extension)
**Play on TV** hands a title to the TV, which plays it from the site itself, from where the laptop was; the laptop isn't needed after that.
1. TV: Settings → Casting → **Connect a laptop** shows an address and a code (once per laptop; 5 minutes).
2. Laptop: enter both in the extension's settings under **Play on TV**. **Send my sync code to the TV** there adds your favourites and history as a profile.
3. Press **Play on TV** in the player, on a title's page or in the toolbar popup. The popup also has pause, ±, next and stop.

Both must be on the same Wi-Fi, with Viewbox TV open. The app's service (`wgt/link.js`, port 47824) listens only while a laptop is connected or a code is on screen. Messages are encrypted with a key made from the code, which is never sent (`ext/link-crypto.js`).

## Title artwork
The artwork, director, episode lengths and ratings, and streaming services (availability by JustWatch; US in the standalone app) come from TMDB, matched by title and year. In the extension they use the TMDB key from its settings. In the standalone app, enter a key in Settings → **Title artwork** (it stays on the TV; needs app 0.10.0 or later installed, not just the in-app update). Without a key, with TizenBrew, or when TMDB has no artwork, the title is shown as text.

## Preview on a computer
```sh
cd tv && npm install && npm run preview   # the app from its start screen, with the real site
npm run preview:sample                    # a made-up site: no account, no address
```
Opens the TV app in a Chrome window at 1920×1080, scaled to fit, with the app's real service, so code sign-in and casting (TV address `127.0.0.1`) work too. Add `-- --fresh` to forget the address and sign-in. Arrows, Enter = OK (hold it for the card menu), Esc = Back, P = Play/Pause, R = red button. It doesn't show how the remote or the TV's older browser behave.

The preview keeps its own browser profile in the temp folder, apart from your normal Chrome.

## Standalone app (.wgt, no TizenBrew)
`tv/wgt/` builds **Viewbox TV** as its own Tizen app to sideload (e.g. with Apps2Samsung):
```sh
cd tv && npm install && npm run wgt   # → dist/ViewboxTV.wgt (unsigned; Apps2Samsung signs it on install)
```
- The app icon comes from `tv/viewbox-logo.png`.
- A Tizen app can't inject script into a website by itself. Like TizenBrew, the app's background service (`wgt/service.js`, adapted from TizenBrew, GPL-3.0) asks the TV's own sdbd to relaunch the app with DevTools, then injects `dist/main.js` (bundled into the app) into every page, at document start.
- So **Developer mode must stay on with Host PC IP `127.0.0.1`**, as for TizenBrew.
- The app has its own storage: sign in and enter the sync code once in Settings.
- Updating means installing a new `.wgt`.

## Updates (standalone app)
The app checks GitHub for a newer release each time it opens. On Home a bar says **Update available: v…**; choose **Update** to download the new interface and reload on it (no reinstall), or **Not now**. Settings → Updates checks on demand.
- A downloaded version must start correctly within 25 seconds, or the app goes back to the previous one and won't offer that version again.
- Releases that change the app's service/package (`"viewboxService"` in package.json) say "needs a reinstall": install the new `ViewboxTV.wgt` as before.
- With TizenBrew, updates come from the module version you added there.

## Notes
- **New episodes come from the site's own show pages, not TMDB.** The site's CSP blocks outside APIs from injected page code, and TizenBrew doesn't bypass CSP. So "new" means actually playable on the site.
- Scans run when the app opens (and when data is over 6 h old), not in the background; no notifications.
- No auto-login: the TV's browser keeps the session.
