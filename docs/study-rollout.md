# Study feature rollout

## Activation and checkout

- The [hosted trial and referral guide](study-trial.md) covers the server budget and web opt-in. Keep both disabled until a spending limit and preview test are approved.
- Pass estimates depend on the model, example token counts and the temporary balance hold. Check low balances and a recovered pass against an approved sandbox purchase. Confirm the balance after a completed response and after cancellation.
- Set `VITE_MONTHLY_SURVEY=1` at build time to show the web checkout preference poll. It collects an anonymous choice through analytics. It creates no subscription or charge.

## Local study

Check a notebook with an exam date, recent quiz attempts and due cards across two decks. Confirm that the dashboard prioritizes upcoming work and that planned review advances across decks. Topic readiness describes recent answers on practiced topics. It cannot predict an exam grade. Check that Teach Back opens the quoted passage and that disconnected users can reach model setup.

## Sync and group practice

For Vercel Preview, connect a dedicated Upstash for Redis database to Preview only, with sensitive variables and connection name `STUDY_PREVIEW`. With `VERCEL_ENV=preview`, the relay requires both `STUDY_PREVIEW_KV_REST_API_URL` and `STUDY_PREVIEW_KV_REST_API_TOKEN`. Redeploy after connecting. Production and local runs use `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` server-side. The availability check only confirms configuration.

Test with disposable notebooks on two devices. Keep pairing codes and full practice links private. Anyone with a sync code can read, update or remove the remote copy.

- Export a backup before pairing in **Settings → Your data**. Test manual sync, concurrent changes, a stale revision and disconnection. Automatic sync supports one notebook per device and checks every five minutes while visible. Remote copies expire 30 days after upload. Local deletions can return from another copy.
- Share a quiz, exam or deck and open the link in another browser. The snapshot expires after seven days. Check that the recipient can practice without sending a score. The group average uses up to 100 recent voluntary submissions and can include repeat attempts.
- A notebook can contain up to 16 MiB of serialized data and a practice set up to 1 MiB and 500 items. Each sealed upload must fit in 700,000 characters. Large attachments can exceed that limit.

## Desktop release

Check the Windows installer signature and macOS app signature and Gatekeeper results in the desktop workflow. Configure signing credentials and notarization before setting the GitHub variable `REQUIRE_INSTALLER_SIGNING=1` to make those checks mandatory. Updater signatures serve a separate purpose.
