# SouGo Pay Sync (Android companion)

This companion listens only to notifications posted by the PhonePe Android package (com.phonepe.app). It processes a notification locally and sends only extracted fields when all of the following are present in that notification:

- an incoming-payment phrase;
- an exact SouGo payment ID (SG...);
- an amount;
- a UTR / UPI transaction reference.

It does not upload raw notification text, names, phone numbers, or unrelated notifications. Personal PhonePe notifications that do not contain an exact SouGo payment ID are ignored locally.

## Important matching limitation

The QR currently puts the SouGo payment ID into the UPI intent transaction-reference field (tr) and note (tn). That does not guarantee PhonePe will include either field in the payee's incoming notification. If PhonePe omits the SouGo ID or UTR from the notification, this app deliberately does not guess based on amount or time and will not auto-approve that payment. This is the fail-closed behavior needed to avoid treating personal receipts as SouGo sales.

## Setup

1. Install the debug APK from the GitHub Actions artifact.
2. Enter the SouGo Worker URL and the SYNC_TOKEN configured as a Cloudflare Worker secret.
3. Enable notification access for SouGo Pay Sync in Android Settings.
4. Keep PhonePe notifications enabled.
5. First test with a low-value SouGo checkout and verify the exact notification fields before enabling automatic approval in production.

The Worker endpoint /api/sync/notification must be deployed with the D1 migration in cloudflare-worker/migrations/0001_payment_sync_events.sql before the app can sync.

## Build

The GitHub Actions workflow builds a debug APK on pushes to this directory. Download the `sougo-pay-sync-debug-apk` artifact from the successful workflow run. The APK is for testing only and is not a Play Store release.
