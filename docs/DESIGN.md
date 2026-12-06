# Design notes

Why the picture looks the way it does, and what turned out to matter when making a Discord presence that runs for months.

## The picture

One word, "Life", set in Schibsted Grotesk Bold on warm paper (`#F4F3EF`). Two inks only: black for what has happened, grey for what has not. Under the word a thin underline carries the same progress as a plain fact. The clock is the only colour, a muted red (`#B5361F`), set in equal-width digit cells so it does not jitter from minute to minute.

The idea is that the word itself is the progress bar: an unfinished word, as if still being written. There is no ring, knob or percentage in the image; the number is in Discord's text line.

### The blink

The stretch of the word just before the boundary (20 px of 832) alternates between ink and grey every 500 ms. The writer is "still drawing there". The blink is deliberately placed *behind* the boundary, never in front of it. Painting ahead of the boundary would, on every other frame, show the viewer more life lived than is true. The underline does not blink: the word is the writing, the underline is the fact.

At some progress values the boundary falls in a gap between letters and nothing visibly blinks. That is expected.

### The small image

A paper-coloured vertical bar on black, an "I" that Discord crops to a circle. Dark theme and light theme both keep a visible rim. Hovering it shows a loading-screen style tip.

## Why 1440 pre-rendered files

Discord shows an image only if it can load it from a public URL (or from assets uploaded to the application, which is limited to a few hundred files). A clock that changes every minute therefore means a different image every minute. Instead of drawing on demand, the renderer draws all 1440 minutes of a day once per *version*, and a tiny static server hands them out. A version is the progress in whole pixels of the bar, so it changes only about every `lifeExpectancyYears * 365.2425 / 832` days (35 days for 80 years), and a new version is drawn in the background while the old one keeps serving.

Each GIF has two frames sharing one palette, otherwise the blink flickers because the colour table changes between frames.

## Discord behaviours observed

These are observations from using it, not documented guarantees; Discord can change them.

- **External image URLs work as `large_image`.** Discord rewrites them to its own proxy form (`mp:external/...`) and keeps the GIF frames. Asset-key registration was less convenient and capped.
- **Animated GIFs animate** when the URL ends in `.gif`: the web client then requests the image with `animated=true`. A URL ending in `.png` gives a still image.
- **Updates are rate limited** to about 5 per 20 seconds, so the hover tip is swapped every 15 seconds. Discord does not tell the program about hovers, so the tip is random, not triggered.
- **Two senders flicker.** If two machines (or two copies) send for the same profile, Discord alternates between them and the mobile app visibly flashes every few seconds. Run one sender.
- **Start timestamps very far in the past** once displayed as `00:00` in an earlier test (before 2015). That was not re-verified on current Discord; `timer: "hour"` (the default) avoids the question: its start time is within the last hour.
- **The local IPC socket closes with the app.** After Discord restarts the daemon reconnects (retrying every 5 seconds) and sends the activity again.

## Tunnel notes

A Cloudflare Quick Tunnel needs no account but its URL changes on each start, and the process can stay alive while no longer reachable. So the program probes its own public URL every 5 minutes and, after three failures in a row, kills and reopens the tunnel. Right after opening, the URL needs about a minute to resolve; the program waits up to two minutes before sending fallback images, because a stale fallback picture looks like a bug.

## What was left out

- No bot, no user token, no Social SDK. A plain local IPC client (`src/discord-ipc.mjs`, frame encoding as in Discord's RPC documentation) is enough for "Playing ...".
- No buttons on the presence.
