# MR 071

Run `npm run storybook` from frontend and open SHIBA II → Radio → Player. Printed Artwork scrubs through a complete turn. For the standalone preview, run `node prototypes/radio/build-hardware.mjs` from frontend and open `index.html`. Rebuild after edits.

Drag the case to move the receiver on the desktop. Use the dock to hide or restore it and Escape to close it with the menu shut.

## Playback

Without configuration, only mechanical effects play and progress follows the station clock. The catalog in `src/application/radio/catalog.json` contains five stations of 20 tracks. Keep each file key with its track when reordering.

For private R2 playback, sign in to the Cloudflare CLI (`cf`) with read access to the Shiba bucket. Run `npm run storybook:radio` from frontend and open [the player](http://127.0.0.1:6006/?path=/story/shiba-ii-radio--player). The local server reads the selected track from `shiba/radio/` and caches up to ten tracks in memory. The player warms the current track before play, then the next two songs and both neighboring stations in parallel. Audio streams as bytes arrive. A cold seek waits until the requested bytes reach the server. Keep Storybook bound to loopback.

For hosted playback set `VITE_RADIO_BASE_URL` in frontend/.env.local to an HTTPS media origin or prefix backed by R2, then restart Storybook or rebuild. For example, with `VITE_RADIO_BASE_URL=https://media.example.com/radio`, upload the first Groove MP3 as `radio/the-groove/01.mp3` with content type `audio/mpeg`. The files must be accessible to listeners. For a private bucket use an authenticated media route that supports byte ranges. Never put R2 credentials in frontend variables.

In **SHIBA II → Radio → Desktop** use the Wi-Fi menu to change local editions. Bellweather, Port Clementine, Mount April and Western Array share four music channels. Selecting Western Array unlocks Unknown. Only Desert Service plays there. Changing network resets the receiver. In the Player story the region control selects the edition directly.

The dock opens the device directly on the desktop. Press the dock icon again to hide or restore it. Escape closes the station menu first, then the device. The optional public build argument `VITE_RADIO_BASE_URL` overrides the default source. It must be a browser-accessible HTTPS prefix or same-origin route. The Civo build defaults to the authenticated /api/radio route. The build includes this value in client code. Never include credentials or signed tokens.

## Programme clock

Each station loops from the Unix epoch in catalog order. Play and tune join live. CH− and CH+ tune adjacent stations. Pressing play again mutes the receiver without pausing its clock.

The Civo release uses the shiba-radio-storage secret in shiba-backend. SHIBA_RADIO_ACCOUNT, SHIBA_RADIO_ACCESS_KEY and SHIBA_RADIO_SECRET_KEY belong only on the server. The reader needs object read access on the shiba bucket. The route requires a session and only serves catalog files under radio/ with byte ranges.

The shared clock plays one recorded presenter link after the first song of each cycle and a 15-second commercial after each song. The regional rotation uses the scripts.json products with a matching entry in studio.json. The four missing recordings have no slots. Studio files live in public/studio. Keep their numbers stable for review and update the duration and transcript when replacing a link. No system speech is used.
