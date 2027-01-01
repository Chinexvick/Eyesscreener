// Central configuration for Dex Eyes. Secrets come from environment variables, never from this file.

export const CHAINS = {
  bsc: { rpcs: ['https://bsc-rpc.publicnode.com','https://bsc-dataseed.binance.org','https://bsc-dataseed1.defibit.io'], key: 'bsc', id: 56, name: 'BNB Chain', short: 'BSC', native: 'BNB', gt: 'bsc', dex: 'bsc', goplus: '56', explorer: 'https://bscscan.com', swap: (a) => `https://pancakeswap.finance/swap?outputCurrency=${a}&chain=bsc` },
  ethereum: { rpcs: ['https://ethereum-rpc.publicnode.com','https://eth.llamarpc.com'], key: 'ethereum', id: 1, name: 'Ethereum', short: 'ETH', native: 'ETH', gt: 'eth', dex: 'ethereum', goplus: '1', explorer: 'https://etherscan.io', swap: (a) => `https://app.uniswap.org/swap?outputCurrency=${a}&chain=mainnet` },
  base: { rpcs: ['https://base-rpc.publicnode.com','https://mainnet.base.org'], key: 'base', id: 8453, name: 'Base', short: 'BASE', native: 'ETH', gt: 'base', dex: 'base', goplus: '8453', explorer: 'https://basescan.org', swap: (a) => `https://app.uniswap.org/swap?outputCurrency=${a}&chain=base` },
  polygon: { rpcs: ['https://polygon-bor-rpc.publicnode.com','https://polygon-rpc.com'], key: 'polygon', id: 137, name: 'Polygon', short: 'POL', native: 'POL', gt: 'polygon_pos', dex: 'polygon', goplus: '137', explorer: 'https://polygonscan.com', swap: (a) => `https://app.uniswap.org/swap?outputCurrency=${a}&chain=polygon` },
  arbitrum: { rpcs: ['https://arbitrum-one-rpc.publicnode.com','https://arb1.arbitrum.io/rpc'], key: 'arbitrum', id: 42161, name: 'Arbitrum', short: 'ARB', native: 'ETH', gt: 'arbitrum', dex: 'arbitrum', goplus: '42161', explorer: 'https://arbiscan.io', swap: (a) => `https://app.uniswap.org/swap?outputCurrency=${a}&chain=arbitrum` },
  optimism: { rpcs: ['https://optimism-rpc.publicnode.com','https://mainnet.optimism.io'], key: 'optimism', id: 10, name: 'Optimism', short: 'OP', native: 'ETH', gt: 'optimism', dex: 'optimism', goplus: '10', explorer: 'https://optimistic.etherscan.io', swap: (a) => `https://app.uniswap.org/swap?outputCurrency=${a}&chain=optimism` },
  avalanche: { rpcs: ['https://avalanche-c-chain-rpc.publicnode.com','https://api.avax.network/ext/bc/C/rpc'], key: 'avalanche', id: 43114, name: 'Avalanche', short: 'AVAX', native: 'AVAX', gt: 'avax', dex: 'avalanche', goplus: '43114', explorer: 'https://snowtrace.io', swap: (a) => `https://app.uniswap.org/swap?outputCurrency=${a}&chain=avalanche` },
};
CHAINS.robinhood = { rpcs: ['https://rpc.mainnet.chain.robinhood.com'], key: 'robinhood', id: 4663, name: 'Robinhood Chain', short: 'HOOD', native: 'ETH', gt: 'robinhood', dex: 'robinhood', goplus: '4663', explorer: 'https://robinhoodchain.blockscout.com', swap: (a) => `https://dexscreener.com/robinhood/${a}` };
CHAINS.solana = { rpcs: [], key: 'solana', type: 'solana', id: null, name: 'Solana', short: 'SOL', native: 'SOL', gt: 'solana', dex: 'solana', goplus: 'solana', explorer: 'https://solscan.io', swap: (a) => `https://jup.ag/swap/SOL-${a}` };
CHAINS.ton = { rpcs: [], key: 'ton', type: 'ton', id: null, name: 'TON', short: 'TON', native: 'TON', gt: 'ton', dex: 'ton', goplus: null, explorer: 'https://tonviewer.com', swap: (a) => `https://dexscreener.com/ton/${a}` };
CHAINS.tron = { rpcs: [], key: 'tron', type: 'tron', id: null, name: 'Tron', short: 'TRX', native: 'TRX', gt: 'tron', dex: 'tron', goplus: 'tron', explorer: 'https://tronscan.org/#', explorerPath: '/token20/', swap: (a) => `https://dexscreener.com/tron/${a}` };
CHAINS.sui = { rpcs: [], key: 'sui', type: 'sui', id: null, name: 'Sui', short: 'SUI', native: 'SUI', gt: 'sui-network', dex: 'sui', goplus: null, explorer: 'https://suivision.xyz', explorerPath: '/coin/', swap: (a) => `https://dexscreener.com/sui/${a}` };
// More EVM chains. Same data sources as the rest: GeckoTerminal, DexScreener and GoPlus.
const evm = (key, id, name, short, native, rpc, explorer, o = {}) => {
  CHAINS[key] = { rpcs: [].concat(rpc), key, id, name, short, native, gt: key, dex: key, goplus: String(id), explorer, swap: (a) => `https://dexscreener.com/${o.dex || key}/${a}`, ...o };
};
evm('linea', 59144, 'Linea', 'LINEA', 'ETH', ['https://linea-rpc.publicnode.com', 'https://rpc.linea.build'], 'https://lineascan.build');
evm('mantle', 5000, 'Mantle', 'MNT', 'MNT', ['https://mantle-rpc.publicnode.com', 'https://rpc.mantle.xyz'], 'https://mantlescan.xyz');
evm('zksync', 324, 'zkSync Era', 'ZK', 'ETH', 'https://mainnet.era.zksync.io', 'https://explorer.zksync.io', { explorerPath: '/address/' });
evm('scroll', 534352, 'Scroll', 'SCR', 'ETH', ['https://scroll-rpc.publicnode.com', 'https://rpc.scroll.io'], 'https://scrollscan.com');
evm('cronos', 25, 'Cronos', 'CRO', 'CRO', ['https://cronos-evm-rpc.publicnode.com', 'https://evm.cronos.org'], 'https://cronoscan.com', { gt: 'cro' });
evm('sonic', 146, 'Sonic', 'S', 'S', ['https://sonic-rpc.publicnode.com', 'https://rpc.soniclabs.com'], 'https://sonicscan.org');
evm('berachain', 80094, 'Berachain', 'BERA', 'BERA', ['https://berachain-rpc.publicnode.com', 'https://rpc.berachain.com'], 'https://berascan.com');
evm('unichain', 130, 'Unichain', 'UNI', 'ETH', ['https://unichain-rpc.publicnode.com', 'https://mainnet.unichain.org'], 'https://uniscan.xyz');
evm('worldchain', 480, 'World Chain', 'WLD', 'ETH', 'https://worldchain-mainnet.g.alchemy.com/public', 'https://worldscan.org', { gt: 'world-chain' });
evm('monad', 143, 'Monad', 'MON', 'MON', 'https://rpc.monad.xyz', 'https://monadscan.com');
evm('hyperevm', 999, 'HyperEVM', 'HYPE', 'HYPE', 'https://rpc.hyperliquid.xyz/evm', 'https://hyperevmscan.io', { goplus: null });
evm('abstract', 2741, 'Abstract', 'ABS', 'ETH', 'https://api.mainnet.abs.xyz', 'https://abscan.org');
evm('plasma', 9745, 'Plasma', 'XPL', 'XPL', 'https://rpc.plasma.to', 'https://plasmascan.to');
evm('pulsechain', 369, 'PulseChain', 'PLS', 'PLS', ['https://pulsechain-rpc.publicnode.com', 'https://rpc.pulsechain.com'], 'https://scan.pulsechain.com', { goplus: null });
// DexScreener does not cover Core, so its market data comes from GeckoTerminal alone.
evm('core', 1116, 'Core', 'CORE', 'CORE', ['https://rpc.coredao.org', 'https://core.drpc.org', 'https://rpc-core.icecreamswap.com'], 'https://scan.coredao.org', { dex: null, goplus: null, swap: (a) => `https://www.geckoterminal.com/core/tokens/${a}` });
// No public price feed covers Asset Chain yet (gt and dex are null): tokens show what the contract itself reports.
evm('assetchain', 42420, 'Asset Chain', 'RWA', 'RWA', ['https://mainnet-rpc.assetchain.org'], 'https://scan.assetchain.org', { gt: null, dex: null, goplus: null, swap: () => null });
// The chains shown in the product, in this order. The first six are the client's fixed order.
export const ENABLED_CHAINS = ['bsc', 'ethereum', 'solana', 'base', 'robinhood', 'ton', 'polygon', 'arbitrum', 'optimism', 'avalanche', 'tron', 'sui', 'sonic', 'berachain', 'hyperevm', 'monad', 'linea', 'mantle', 'zksync', 'scroll', 'cronos', 'unichain', 'worldchain', 'abstract', 'plasma', 'pulsechain', 'core', 'assetchain'];
export const DEFAULT_CHAIN = 'bsc';

// ---- Payments (manual, on BNB Chain) ----
export const PAYMENT_CHAIN = 'bsc';
export const PAYMENT_WALLET = (process.env.PAYMENT_WALLET || '0x767AA18BF7198F44A68CCc852E75D48484B92fdE').trim();
export const USDT_BSC = '0x55d398326f99059fF775485246999027B3197955'; // BSC-USD (USDT), 18 decimals
export const USDT_DECIMALS = 18;
// $EYES, the platform token, is accepted as a third way to pay. Only this exact contract counts; look-alike tokens are ignored.
export const EYES_TOKEN = '0xcBb6aFd32A53485681104f97CF52D2B0D28eF92f';
export const EYES_PAYMENTS = process.env.EYES_PAYMENTS !== '0';
export const EYES_MIN_LIQUIDITY_USD = Number(process.env.EYES_MIN_LIQUIDITY_USD || 500);
export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const BSC_RPCS = [
  'https://bsc-dataseed.binance.org',
  'https://bsc-rpc.publicnode.com',
  'https://bsc-dataseed1.defibit.io',
  'https://bsc-dataseed1.ninicoin.io',
];
export const REQUIRED_CONFIRMATIONS = Number(process.env.REQUIRED_CONFIRMATIONS || 3);
export const TOLERANCE_USD = Number(process.env.PAYMENT_TOLERANCE_USD || 1);
export const ORDER_TTL_MIN = 60;

export const LISTING_FEE_USD = 30;
export const PROFILE_FEE_USD = 10; // claim a token once, then update its banner, logo, links and description
export const PLANS = {
  pro_1m: { id: 'pro_1m', label: 'Pro · 1 month', usd: 10, days: 30 },
  pro_3m: { id: 'pro_3m', label: 'Pro · 3 months', usd: 25, days: 90 },
  pro_12m: { id: 'pro_12m', label: 'Pro · 12 months', usd: 50, days: 365 },
};

// Paid Trending boost: how long a token is pushed up the Trending tab.
export const TRENDING_PLANS = {
  tr_3h: { id: 'tr_3h', label: '3 hours', usd: 10, hours: 3 },
  tr_6h: { id: 'tr_6h', label: '6 hours', usd: 20, hours: 6 },
  tr_12h: { id: 'tr_12h', label: '12 hours', usd: 30, hours: 12 },
  tr_24h: { id: 'tr_24h', label: '24 hours', usd: 50, hours: 24 },
};

// What each Pro plan really unlocks. null = unlimited.
export const PLAN_TIERS = {
  pro_1m: { name: 'Pro', reports: 25, alerts: 10, watchlist: 40 },
  pro_3m: { name: 'Pro Plus', reports: 100, alerts: 40, watchlist: 150 },
  pro_12m: { name: 'Pro Elite', reports: null, alerts: null, watchlist: null },
};
export const FREE_LIMITS = { investigatePerDay: 5, investigateAnonPerDay: 3, alerts: 3, watchlist: 10 };

// ---- Official listed tokens ----
// Tokens whose contract could not be verified on-chain are kept as `pending` and are not shown.
export const OFFICIAL_TOKENS = [
  { slug: 'eyes', symbol: 'EYES', name: '$EYES', chain: 'bsc', address: '0xcbb6afd32a53485681104f97cf52d2b0d28ef92f', logo: '/assets/tokens/eyes.png', banner: '/assets/brand/eyes-token.jpg', flagship: true, tagline: 'A Meme with a Mission: decentralized education & social impact ecosystem.' },
  { slug: 'pleko', symbol: 'PLEKO', name: '$PLEKO', chain: 'ethereum', address: '0x27cf7825aa710671b344486b3f70279919e87d87', logo: '/assets/tokens/pleko.png', tagline: 'Community-driven, impact-powered Web3 project for environmental protection, technology and restoration.' },
  { slug: 'zuba', symbol: 'ZUBA', name: 'ZUBA', chain: 'bsc', address: '0x914F09c21C399837A3694d57260a71a27E9421aE', banner: '/assets/tokens/zuba-banner.jpg', logo: 'https://cdn.dexscreener.com/cms/images/VOvqnXd19-6bBqz3?width=400&height=400&quality=95&format=auto' },
  { slug: 'gracia', symbol: 'GRACIA', name: 'Gracia Token', chain: 'bsc', address: '0x8B4E7b09c4c88fAA543945910437c831deC9A91b', logo: '/assets/tokens/gracia.png' },
  { slug: 'snowcat', symbol: 'SNOWCAT', name: 'Snow Cat', chain: 'bsc', address: '0x18D1632B35071CD965B0679854E28383d6F983b6', logo: '/assets/tokens/snowcat.png', tagline: 'Decentralized · Community · Meow Power.' },
  // Logo is served from DexScreener until the team supplies their own file.
  { slug: 'wkc', symbol: 'WKC', name: 'Wiki Cat', chain: 'bsc', address: '0x6Ec90334d89dBdc89E08A133271be3d104128Edb', logo: '/assets/tokens/wkc.png' },
  { slug: 'abeg', symbol: 'ABEG', name: 'GOD ABEG', chain: 'solana', address: '9MwVJ7z1SYDutK4hNwhc7kY4ExN3pHMab29Sw6rxpump', logo: 'https://assets.geckoterminal.com/xq3gyqkqpwvskq2bmstv269ykesg' },
];

// Tokens that carry the green badge until the admin changes it in the console. Every other listing has the gold one.
export const DEFAULT_GREEN = [
  ...OFFICIAL_TOKENS.filter((t) => ['eyes', 'pleko', 'zuba', 'gracia'].includes(t.slug)).map((t) => `${t.chain}:${t.address}`),
  'solana:6oRgRQDZ8RyjbcQZJpsoxUMCXBNXWMgQwPCx4UgRpump', // CHOPLIFE
];

export const POPULAR_STOCKS = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL', 'META', 'JPM'];

export const isEvmAddress = (a) => typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a);
export const isSolAddress = (a) => typeof a === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a);
export const isTonAddress = (a) => typeof a === 'string' && /^(EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}$/.test(a);
export const isTronAddress = (a) => typeof a === 'string' && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a);
export const isSuiAddress = (a) => typeof a === 'string' && /^0x[0-9a-fA-F]{1,64}::[A-Za-z_]\w{0,127}::[A-Za-z_]\w{0,127}$/.test(a);
export const isAddress = (a) => isEvmAddress(a) || isSolAddress(a) || isTonAddress(a) || isTronAddress(a) || isSuiAddress(a);
// Pools look like token addresses on most chains; some DEXes use a 32-byte pool id instead.
export const isPool = (a) => isAddress(a) || (typeof a === 'string' && /^0x[0-9a-fA-F]{64}$/.test(a));
// Which family of chain an address belongs to (undefined = EVM).
export const addressKind = (a) => (isEvmAddress(a) ? undefined : isTonAddress(a) ? 'ton' : isTronAddress(a) ? 'tron' : isSuiAddress(a) ? 'sui' : 'solana');
export const lc = (s) => String(s || '').toLowerCase();

// Stocks and Forex analysis are open to everyone for the launch month. Set STOCKS_FOREX_PRO=1 to make them Pro again.
export const FREE_STOCKS_FOREX = process.env.STOCKS_FOREX_PRO !== '1';
