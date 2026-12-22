# Steadyfund

A private fund manager simulator. It reads live prices from Fyers. All buys and sells are simulated.
It runs on Cloudflare's free plan, with a D1 database that Cloudflare creates on the first deploy.

## Put it online
1. Upload everything in this folder to a **private** GitHub repository.
2. In Cloudflare: Workers & Pages > Create application > GitHub > pick the repository. Name: `steadyfund`. Deploy command: `npx wrangler deploy`. Leave the build command empty. Save and Deploy.
3. In the new Worker: Settings > Variables and Secrets > Add. Type: Secret. Name: `SETUP_CODE`. Value: your own long private code (12 or more characters). Deploy. Keep a copy somewhere safe.
4. Open the `workers.dev` address and set up your sign-in with that code.
5. In Fyers, create an app. Use the Redirect URL shown on the Connect Fyers screen. Allow market data only.

## Good to know
- Connect Fyers once each market day. Fyers ends every login at 6:30 AM.
- Forgot password: use the link on the sign-in page, with your setup code.
- If you change `SETUP_CODE`, sign in again through "Forgot your password?" and enter your Fyers keys again. Your fund stays safe.
- Charges use Fyers' equity delivery rates checked in December 2026 (`src/engine.js`).
- The Nifty 500 list is in `src/nifty500.js`. Replace it when the index changes.
- Dividends are not counted.
- Never put passwords, the setup code or Fyers keys in this repository.

## Tests
`npm install`, then `npm test`
