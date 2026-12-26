# MR 071

Run `npm run storybook` from frontend and open SHIBA II → Radio → The Groove. Printed Artwork scrubs through a complete turn. For the standalone preview, run `node prototypes/radio/build-hardware.mjs` from frontend and open `index.html`. Rebuild after edits.

## Playback

Without configuration, only mechanical effects play and progress follows the station clock. The catalog in `src/application/radio/catalog.json` contains five stations of 20 tracks. Keep each file key with its track when reordering.

For private R2 playback, sign in to the Cloudflare CLI (`cf`) with read access to the Shiba bucket. Run `npm run storybook:radio` from frontend and open [the player](http://127.0.0.1:6006/?path=/story/shiba-ii-radio--player). The local server reads the selected track from `shiba/radio/` and caches up to ten tracks in memory. The player warms the current track before play, then the next two songs and both neighboring stations in parallel. Audio streams as bytes arrive. A cold seek waits until the requested bytes reach the server. Keep Storybook bound to loopback.

For hosted playback set `VITE_RADIO_BASE_URL` in frontend/.env.local to an HTTPS media origin or prefix backed by R2, then restart Storybook or rebuild. For example, with `VITE_RADIO_BASE_URL=https://media.example.com/radio`, upload the first Groove MP3 as `radio/the-groove/01.mp3` with content type `audio/mpeg`. The files must be accessible to listeners. For a private bucket use an authenticated media route that supports byte ranges. Never put R2 credentials in frontend variables.

Each station loops from the Unix epoch in catalog order. Call `stationAt(stationIndex, Date.now())` for the song and timestamp in seconds. Play and tune join live. Previous and next start a track from its beginning until you retune.

Press play or tune to start. Release the wheel or artwork to tune to the nearest station. In the menu, press center to confirm. Previous and next wrap within a station. A missing file pauses the player so you can skip or retry.
