# SouGo Pay Sync Worker

This is a separate Worker. It does not replace or modify the live SouGo checkout Worker.

## Deploy from Windows PowerShell

Run these commands from the cloudflare-worker folder:

1. Install Wrangler if needed: npm install --save-dev wrangler
2. Authenticate: npx wrangler login
3. Apply the idempotent D1 migration: npx wrangler d1 migrations apply sougo-payments-db --remote
4. Deploy this separate Worker: npx wrangler deploy
5. Generate and store a private sync token:

   $token = node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"
   $token | npx wrangler secret put SYNC_TOKEN
   Write-Output $token

6. Install the SouGo Pay Sync APK and paste the token into its Sync token field.

The Worker URL is:
https://sougo-pay-sync.avgovardhanreddy2002.workers.dev

Check it after deployment:
https://sougo-pay-sync.avgovardhanreddy2002.workers.dev/api/health

## Safety rules

The Android app reads PhonePe notifications locally. It forwards only a notification that contains an incoming-payment phrase, an exact SouGo payment ID, the amount and a UTR. It does not upload raw notification text or unrelated/personal notifications.

PhonePe may omit the UPI intent note/reference from the payee notification. If that happens, the app deliberately ignores the notification instead of guessing by amount. Automatic approval will work only if the notification actually contains all required matching fields. Test with a small payment before relying on automatic approval.
