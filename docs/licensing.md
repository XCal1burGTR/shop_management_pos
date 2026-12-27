# Licensing and the 14-day trial

RetailOS checks licence keys **offline**. No server is needed for the app to work.

## How it works

- On first launch the app starts a **14-day trial**. Everything works during the trial.
- The trial start is kept in two places (the data store and a small file in the user's app-data
  folder), so deleting one doesn't restart it. Moving the PC's clock back by more than a day ends
  the trial.
- When the trial ends, **billing pauses** (the POS screen shows the activation panel). Products,
  bills, credits and settings stay viewable. Nothing is deleted.
- A licence key is a signed text string: `RTOS1.<payload>.<signature>`.
  The payload holds shop name, plan, expiry date and optionally a **device code** that locks the
  key to one computer. The signature is Ed25519, made with **your private key**. The app ships
  only the **public key**, so it can check keys but can't make them.

## One-time setup (you, the seller)

```bash
node scripts/licence/generate-keypair.mjs
```

- Writes your private key to `licence-keys/private.pem`. **Back it up somewhere safe and never
  commit it** (`licence-keys/` is in `.gitignore`). If you lose it, new keys won't work on
  installs that already have the old public key.
- Writes the public key into `electron/licence-public-key.js`. Commit that file and rebuild.

Until you do this, the trial works but the app says it can't accept keys.

## Issuing a key

```bash
# 1-year key
node scripts/licence/issue-licence.mjs --name "Sharma Stores" --plan yearly --days 365
# lifetime key
node scripts/licence/issue-licence.mjs --name "Sharma Stores" --plan lifetime
# lock to one computer (customer reads the device code in Settings > Licence)
node scripts/licence/issue-licence.mjs --name "Sharma Stores" --days 365 --machine BCC3FCC9DE0EAD9A
```

The customer pastes the key in **Settings > Licence** (or on the POS screen once the trial ends).

## Selling online with Razorpay (stub, not wired up)

`scripts/licence/razorpay-webhook-stub.mjs` shows the flow:

1. Your website creates a Razorpay order with `notes: { shop_name, plan, device_code }`.
2. Razorpay calls your webhook on `payment.captured`.
3. The webhook checks the `X-Razorpay-Signature` header with your webhook secret
   (`isGenuineRazorpayEvent`), then makes a key (`handlePaidEvent`) with your private key.
4. You email the key to the buyer (TODO: pick an email service).

This must run on a server you control (the private key must never ship inside the app).

## Honest limits

Offline keys stop casual copying, not a determined cracker: anyone can edit the shipped
JavaScript to skip the check. Making the GitHub repo private and code-signing the installer
matter more than any licence scheme.
