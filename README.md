# Dex Eyes

Multi-chain token screener (BNB Chain, Ethereum, Base, Polygon, Arbitrum, Optimism, Avalanche) with live DEX data, GoPlus contract-security checks, plain-English reports, alerts, Pro stock analysis and manual BNB/USDT payments for Pro plans and token listings.

## Layout
- `src/` + `tools/build_pages.py`: static page generator (`python3 tools/build_pages.py` writes the root `*.html`).
- `js/`, `css/`: front end (`js/dex.js` is the shared core).
- `api/[...slug].js` → `lib/router.js`: Vercel serverless API (one function).
- `lib/`: config (official tokens, plans, fees), providers, risk model, payments verifier, auth.
- `test/`: `npm test` (payment logic against an in-memory Postgres and a simulated chain).
- `tools/dev_server.mjs`: local server with in-memory DB: `node tools/dev_server.mjs 3000`.
- `app/`: Flutter app (still on the old branding).

## Environment variables (Vercel, server side only)
| Name | Purpose |
|---|---|
| `DATABASE_URL` | Neon/Postgres (added by the Vercel Neon integration). Tables are created automatically. |
| `SESSION_SECRET` | Signs login cookies |
| `COINGECKO_API_KEY` | CoinGecko demo key |
| `TWELVEDATA_API_KEY` | Stock analysis (Pro) |
| `PAYMENT_WALLET` | Receiving wallet (defaults to the Dex Eyes wallet) |
| `CRON_SECRET` | Protects `/api/cron/sweep` (daily re-check of pending payments) |
| `ADMIN_EMAILS` | Comma separated admin accounts |

## Payments
Users create an order (price locked for 60 min), send BNB or USDT (BEP-20) from the wallet they entered, then paste the transaction hash. The server checks the receipt on BNB Chain: success status, recipient, sender, amount within $1 of the price (over or under), 3 confirmations, not older than the order, hash never used before. The order then unlocks Pro or lists the token in one atomic database statement.

Official tokens live in `lib/config.js` (`OFFICIAL_TOKENS`); entries with `pending` are not shown until a verified contract is added.
