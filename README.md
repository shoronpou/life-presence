# life-presence

> Your life, as a Discord game in progress.

[日本語](README.ja.md)

![A Discord activity card: "Playing Life", with an unfinished word "Life" half in ink, "Progress 39.91%" and a clock](docs/hero.gif)

*A mock-up of the activity card (no Discord assets); the timer shows the default `"hour"` mode. The numbers come from the example config, not a real person.*

## What and why

`life-presence` keeps one line on your Discord profile: **Playing Life, Progress 39.91%**. The percentage is the time you have lived divided by a life expectancy you choose. The picture next to it is the word "Life", typeset in ink and grey: the ink reaches as far as your progress, and the stretch just before the boundary blinks, like a word still being written. A small clock under it shows the time in the zone you pick.

It is a small art piece, not a health tool. Looking at a game status that never finishes is a good reminder that it is not unlimited.

It talks to the Discord app on your machine over its local IPC socket, the same way games do. No user token, no bot, no scraping.

## Quick start

Requirements: Node.js 22 or newer, the Discord desktop app running, and Chrome, Edge or a Playwright Chromium (only needed to draw the images).

```sh
git clone https://github.com/shoronpou/life-presence.git
cd life-presence
npm install
cp config.example.json config.json     # Windows: copy config.example.json config.json
```

1. Edit `config.json`: set `birthDate`, `lifeExpectancyYears` and `timezone`.
2. Create your own Discord application at <https://discord.com/developers/applications> (New Application). Its **name is what shows after "Playing"**, so call it "Life" or anything you like. Copy the **Application ID** into `applicationId`.
3. Check what will be sent. This does not touch Discord:
   ```sh
   npm run preview
   ```
4. Run it:
   ```sh
   npm start
   ```
   The first start draws a day of images (1440 small GIFs, about 45 MB; it took about 15 minutes on a busy laptop, and a few minutes on an idle one) into the data directory. Until they exist, only the text (or your fallback images) is shown.

To get the picture and the hover tips on Discord, the images have to be reachable from the internet. Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and set `"tunnel": "cloudflared"`; see [Privacy](#privacy) for what that exposes. Optionally upload `small.png` (found under the data directory, `renders/ink-1/v<N>/`) as the application's icon.

On Windows you can run it in the background:

```powershell
powershell -ExecutionPolicy Bypass -File start.ps1                 # background, hidden window, log in the data directory
powershell -ExecutionPolicy Bypass -File stop.ps1                  # stop (the presence disappears)
powershell -ExecutionPolicy Bypass -File install-autostart.ps1     # start at logon; add -Remove to undo
```

Tests (offline, no Discord, no browser): `npm test`.

## Configuration

`config.json` is read on start and re-read every 30 seconds, so most edits apply without a restart (`port` needs one). It is git-ignored. If it does not exist, `config.example.json` is used.

| Key | Default | Meaning |
|---|---|---|
| `applicationId` | `""` | Application ID of your Discord application. Empty: nothing is sent. |
| `birthDate` | `"1995-01-01T00:00:00"` | `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm[:ss]`, read as local time in `birthTimezone`. An explicit offset (`...+09:00`) or `Z` is also accepted. |
| `birthTimezone` | `"UTC"` | IANA zone for `birthDate`. |
| `lifeExpectancyYears` | `80` | The denominator. Years are 365.2425 days. |
| `timezone` | `"America/New_York"` | IANA zone for the clock in the picture and its hover text. DST is automatic. |
| `timer` | `"hour"` | Discord's elapsed timer: `"hour"` shows only minutes and seconds of the current hour (reveals nothing), `"birth"` counts from your birth date, `"off"` hides it. |
| `progressFormat` | `"Progress {percent}%"` | The first line. `{percent}` is cut, not rounded, to 2 decimals. |
| `tips` | `null` | Array of hover texts; `null` uses the built-in loading-screen tips. |
| `tunnel` | `"off"` | `"cloudflared"` opens a free Quick Tunnel so Discord can load the images. |
| `port` | `47871` | Local port of the image server (127.0.0.1 only). |
| `fallbackLargeImage`, `fallbackSmallImage` | `null` | Public image URLs used while the tunnel is down. |

Environment variables: `LIFE_PRESENCE_HOME` (data directory; default `%APPDATA%\life-presence` on Windows, `~/.life-presence` elsewhere), `LIFE_PRESENCE_CONFIG` (config file path), `LIFE_PRESENCE_BROWSER` (`chrome`, `msedge` or a path to a Chromium-family executable), `CLOUDFLARED` (path to cloudflared).

## How it works

- `src/life.mjs` computes progress, hours lived and the clock from the current time on every call, so sleep and clock changes never leave it stale.
- `src/render-set.mjs` draws the picture in headless Chromium and writes 1440 two-frame GIFs (one per minute of the day) per *version*. A version is the progress in pixels of the 832 px bar, so a new set is needed roughly every 35 days for an 80-year life; the daemon draws it in the background and keeps serving the previous one meanwhile.
- `src/server.mjs` serves those files on `127.0.0.1` and nothing else (everything else is 404, no directory listing).
- `src/tunnel.mjs` optionally runs a Cloudflare Quick Tunnel to that server and probes it from outside every 5 minutes, reopening it if it stops answering.
- `src/index.mjs` sends the activity to Discord each minute, and when the hover tip changes (every 15 seconds). If Discord is closed it retries every 5 seconds.

More on the drawing and the Discord quirks in [docs/DESIGN.md](docs/DESIGN.md).

## Privacy

- **No user token.** The program only knows your Application ID and speaks to the Discord app on the same machine.
- **The image server listens on 127.0.0.1 only.** It serves `/v<N>/<HHMM>.gif` and `/v<N>/small.png`, nothing else.
- **With `tunnel: "cloudflared"`, those same images are reachable by anyone who has the random `*.trycloudflare.com` URL.** This program does not publish the URL, but it is part of the presence data that Discord's image proxy fetches from, so assume it can be found and treat the images as public while the tunnel runs. The images contain your progress bar position and the clock, no text about you. The tunnel closes when the program stops.
- **What viewers of your profile can infer.** Progress together with your chosen life expectancy reveals roughly how old you are. With `timer: "birth"` the elapsed timer is counted from your birth date, so anyone can read it off. The default `"hour"` avoids that; with `"off"` there is no timer at all. A fictional `birthDate` also works.
- Nothing is sent anywhere except to Discord (locally) and, if enabled, to Cloudflare for the tunnel.

## License

[MIT](LICENSE). The font Schibsted Grotesk (`src/fonts/`) is licensed under the SIL Open Font License 1.1; see `src/fonts/OFL.txt`.
