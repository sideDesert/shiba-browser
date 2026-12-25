# Browser alerts

Apply migration 012. Give every Go replica the same two values through `shiba-secrets`. Leaving both blank disables delivery and hides the opt-in button.

- Set `VAPID_CONTACT` to a monitored email address or an HTTPS contact URL.
- Set `VAPID_PRIVATE_KEY` to a persistent base64url P-256 private key. Generate it once in a private terminal and store it in your secret manager. The backend derives the public key. Changing keys requires browsers to subscribe again.

```sh
node -e "console.log(require('node:crypto').generateKeyPairSync('ec', {namedCurve:'prime256v1'}).privateKey.export({format:'jwk'}).d)"
```

Restart the backend and deploy the frontend including `/sw.js`. Open Shiba over HTTPS or localhost, open Notifications, press **Alerts off** and allow notifications. On iOS use the Home Screen web app. Sign out or switch alerts off to stop delivery for this browser.

To verify, close Shiba's tab and send a DM from a second account. The notification should show a generic message and open the correct chat. Test a group message and a friend request too. Click inside Shiba once to unlock audio. Open tabs in the same browser profile share one ping per notification, including in the background. If no tab can play audio, the browser requests the system sound. Check browser and OS notification permissions if alerts are muted.

The Go worker leases Postgres rows every second. It skips read or dismissed items, retries failed sends at 30-second intervals up to five attempts, discards jobs older than five minutes and removes expired devices on HTTP 404 or 410. Inspect queue counts without logging subscription URLs or keys.

```sql
SELECT attempts, count(*), min(created_at) FROM push_outbox GROUP BY attempts;
```
