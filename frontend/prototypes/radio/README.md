# MR 071

Run `npm run storybook` from frontend and open SHIBA II → Radio → Player. Printed Artwork scrubs through a complete turn. For the standalone preview, run `node prototypes/radio/build-hardware.mjs` from frontend and open `index.html`. Rebuild after edits.

## Playback

Without configuration, only mechanical effects play and progress follows the station clock. The catalog in `src/application/radio/catalog.json` contains five stations of 20 tracks. Keep each file key with its track when reordering.

For private R2 playback, sign in to the Cloudflare CLI (`cf`) with read access to the Shiba bucket. Run `npm run storybook:radio` from frontend and open [the player](http://127.0.0.1:6006/?path=/story/shiba-ii-radio--player). The local server reads the selected track from `shiba/radio/` and caches up to ten tracks in memory. The player warms the current track before play, then the next two songs and both neighboring stations in parallel. Audio streams as bytes arrive. A cold seek waits until the requested bytes reach the server. Keep Storybook bound to loopback.

For hosted playback set `VITE_RADIO_BASE_URL` in frontend/.env.local to an HTTPS media origin or prefix backed by R2, then restart Storybook or rebuild. For example, with `VITE_RADIO_BASE_URL=https://media.example.com/radio`, upload the first Groove MP3 as `radio/the-groove/01.mp3` with content type `audio/mpeg`. The files must be accessible to listeners. For a private bucket use an authenticated media route that supports byte ranges. Never put R2 credentials in frontend variables.

In **SHIBA II → Radio → Desktop** use the Wi-Fi menu to change local editions. Bellweather, Port Clementine, Mount April and Western Array share four music channels. Selecting Western Array unlocks Unknown. Only Desert Service plays there. Changing network resets the receiver. In the Player story the region control selects the edition directly.

The production dock uses this receiver only when the public build argument `VITE_RADIO_BASE_URL` is supplied to the frontend image build. It must be a browser-accessible HTTPS prefix or same-origin route. The current CI build supplies no origin. The build includes this value in client code. Never include credentials or signed tokens.

## Programme clock

Each station loops from the Unix epoch in catalog order. Call `stationAt(stationIndex, Date.now())` for the current segment and timestamp in seconds. Pass the Wi-Fi index as argument three to tune a specific edition. During speech, `voice` identifies the presenter and `song.title` contains the transcript. Studio identifiers are never sent to the media origin. Play and tune join live. CH− and CH+ tune to adjacent stations and wrap at either end.

Press play or tune to start. Play/pause and the space bar silence or resume the live broadcast without stopping the station clock. Release the wheel or artwork to tune to the nearest station. In the menu, press center to confirm. If a track is unavailable, retry or change stations.

The script library lives in `src/application/radio/scripts.json`. Each region rotates twenty host-read commercials. Allow 15 seconds after every song, with a 12-second local link first after tracks 1, 5, 9, 13 and 17. Morning starts at 05 UTC, evening at 12, night at 19 and late night at 23. The break start selects the spoken daypart. The cycle start selects ad order. Each listener joins the same segment. Speech uses local English voices with per-host pitch and rate. On devices without a local English voice only the transcript appears. Joining a spoken segment estimates the current word from elapsed time.

The player casts Nell Mercer on Continental and moves Frankie Bloom to The Groove. Arthur Finch reads occasional public notices. Moonlight Service and Public Broadcast have no presets. The unmarked transmission remains separate.
