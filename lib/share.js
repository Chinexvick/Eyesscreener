// Short links: /t/<chain>/<address>. Chat apps read the token's name, price and picture from here; people go straight to the token page.
import { CHAINS, isAddress, lc } from './config.js';
import { dexTokens } from './providers.js';
import { listingMeta, logoFields } from './service.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (n) => (n == null ? null : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(0)}`);
function price(n) {
  if (n >= 1) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  const s = n.toFixed(18), z = s.split('.')[1].match(/^0*/)[0].length;
  return `$${n.toFixed(Math.min(18, z + 4))}`;
}

export async function sharePage(req, res, chain, address) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const origin = /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `${/^(localhost|127\.)/.test(host) ? 'http' : 'https'}://${host}` : 'https://eyesscreener.vercel.app';
  const ok = Object.hasOwn(CHAINS, chain) && isAddress(address);
  const to = ok ? `/token?chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}` : '/';
  let title = 'Dex Eyes | See Everything. Invest Wisely.', desc = 'Live token prices, safety checks and community votes.', image = '/assets/brand/og-image.png', wide = true;
  if (ok) {
    const [meta, mk] = await Promise.all([listingMeta(chain, address), dexTokens(chain, [address]).catch(() => ({}))]);
    const m = mk[lc(address)], name = meta?.name || m?.name, symbol = meta?.symbol || m?.symbol;
    if (name) {
      const ch = m?.change?.h24;
      title = `${name} (${symbol}) on ${CHAINS[chain].name} | Dex Eyes`;
      desc = [m?.priceUsd != null && `Price ${price(m.priceUsd)}`, ch != null && `24h ${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%`, m?.marketCap != null && `Market cap ${money(m.marketCap)}`].filter(Boolean).join(' · ');
      desc = (desc ? desc + '. ' : '') + 'See the chart and safety report, and vote on Dex Eyes.';
      const wideBanner = meta?.profileBanner || (/-banner\.jpg$/.test(meta?.banner || '') ? meta.banner : null);
      if (wideBanner) image = wideBanner;
      else { const l = logoFields(chain, address, meta?.logo, m?.image).logo; if (l) { image = l; wide = false; } }
    }
  }
  const img = /^https?:/.test(image) ? image : origin + image, self = ok ? `${origin}/t/${chain}/${encodeURIComponent(address)}` : origin + '/';
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex, follow">
<meta property="og:type" content="website"><meta property="og:site_name" content="Dex Eyes"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(self)}"><meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="${wide ? 'summary_large_image' : 'summary'}"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}">
<script>location.replace(${JSON.stringify(to).replace(/</g, '\\u003c')})</script></head><body style="font-family:system-ui;padding:24px"><a href="${esc(to)}">Open ${esc(title)}</a></body></html>`);
}
