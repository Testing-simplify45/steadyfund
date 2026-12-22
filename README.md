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
- Stocks and ETFs come from Fyers' own daily NSE list. `public/stocks.json` is the built-in list used if that cannot load. The Nifty 500 tab uses the index list of 2026.
- ETFs: gold, silver, debt and overseas ETFs have no STT. Share-based ETFs pay 0.001% on selling.
- Motion follows the guidance in github.com/plugin87/ux-ui-agent-skills (MIT).
- Dividends are not counted.
- Sale money and FDs closed early are "being processed" and become ready on the next market day.
- FDs use simple daily interest. The suggested rates are SBI's public rates of December 2026 (`fdRate` in `src/engine.js`).
- Company updates come from NSE's public RSS feeds, collected every 10 minutes and kept for 60 days.
- Gold and silver ETFs together can take up to 20% of the money put in.
- Never put passwords, the setup code or Fyers keys in this repository.

## Tests
`npm install`, then `npm test` 
