# SHIBA II in Storybook

From `frontend`, run `npm run storybook` and open [Application](http://127.0.0.1:6006/?path=/story/shiba-ii-application--application).

Application exercises the desktop and Lounge with sample conversations, camera clips and a simulated browser session. Use the dock to open Radio, Settings and Sidedesert. Use the production route to test authentication and live backend connections.

With Storybook running, run `node scripts/verify-storybook-hardware.mjs`, `node scripts/verify-settings-screen.mjs` and `node scripts/verify-sidedesert.mjs`. Set `STORYBOOK_URL` if the server uses a different origin.
