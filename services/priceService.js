// services/priceService.js
const axios = require('axios');

const http = axios.create({ timeout: 8000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, retries = 2, delay = 500) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === retries) throw err;
      await sleep(delay * attempt);
    }
  }
}

// ─── Exchange fetchers ────────────────────────────────────────────────────────

async function fetchBinance(pair) {
  const symbol = pair.toUpperCase().replace(/[-_/]/g, '');
  const { data } = await http.get(`https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`);
  if (!data?.price) throw new Error('No price in Binance response');
  return { price: parseFloat(data.price), source: 'Binance' };
}

async function fetchBybit(pair) {
  const symbol = pair.toUpperCase().replace(/[-_/]/g, '');
  const { data } = await http.get(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${symbol}`);
  const item = data?.result?.list?.[0];
  if (!item?.lastPrice) throw new Error('No price in Bybit response');
  return { price: parseFloat(item.lastPrice), source: 'Bybit' };
}

async function fetchKuCoin(pair) {
  const p = pair.toUpperCase().replace(/[-_/]/g, '');
  // Build KuCoin symbol: BTCUSDT → BTC-USDT
  const stables = ['USDT', 'USDC', 'BTC', 'ETH', 'BNB'];
  let symbol = p;
  for (const s of stables) {
    if (p.endsWith(s)) {
      symbol = `${p.slice(0, -s.length)}-${s}`;
      break;
    }
  }
  const { data } = await http.get(`https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=${symbol}`);
  if (!data?.data?.price) throw new Error('No price in KuCoin response');
  return { price: parseFloat(data.data.price), source: 'KuCoin' };
}

async function fetchCoinGecko(pair) {
  const apiKey = process.env.COINGECKO_API_KEY;
  const headers = apiKey ? { 'x-cg-demo-api-key': apiKey } : {};
  const coinId = pair.toUpperCase().replace(/[-_/]/g, '').replace('USDT', '').replace('USDC', '').toLowerCase();

  // Search for the coin
  const searchRes = await http.get(`https://api.coingecko.com/api/v3/search?query=${coinId}`, { headers });
  const coin = searchRes.data?.coins?.[0];
  if (!coin) throw new Error(`CoinGecko: coin not found for ${pair}`);

  const priceRes = await http.get(`https://api.coingecko.com/api/v3/simple/price?ids=${coin.id}&vs_currencies=usd`, { headers });
  const price = priceRes.data?.[coin.id]?.usd;
  if (!price) throw new Error('No price in CoinGecko response');
  return { price, source: 'CoinGecko' };
}

// ─── Fetcher order — KuCoin first since Binance/Bybit block cloud IPs ────────
// On local: tries Binance first (fast)
// On Render/cloud: Binance 451, Bybit 403 → falls through to KuCoin quickly

const FETCHERS = [
  { name: 'Binance',   fn: fetchBinance },
  { name: 'Bybit',     fn: fetchBybit },
  { name: 'KuCoin',    fn: fetchKuCoin },
  { name: 'CoinGecko', fn: fetchCoinGecko },
];

// On cloud deployments, skip straight to KuCoin to avoid wasted retries
const IS_CLOUD = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';

const ACTIVE_FETCHERS = IS_CLOUD
  ? [
      { name: 'KuCoin',    fn: fetchKuCoin },
      { name: 'CoinGecko', fn: fetchCoinGecko },
    ]
  : FETCHERS;

/**
 * Get current price for a trading pair
 * @param {string} pair - e.g. "BTCUSDT"
 * @returns {{ price: number, source: string }}
 */
async function getPrice(pair) {
  const errors = [];
  for (const { name, fn } of ACTIVE_FETCHERS) {
    try {
      const result = await withRetry(() => fn(pair), 2, 500);
      console.log(`[PriceService] ${pair} = $${result.price} (${result.source})`);
      return result;
    } catch (err) {
      errors.push(`${name}: ${err.message}`);
      console.warn(`[PriceService] ${name} failed for ${pair}: ${err.message}`);
    }
  }
  throw new Error(`All exchanges failed for ${pair}:\n${errors.join('\n')}`);
}

/**
 * Batch fetch prices for multiple pairs
 */
async function getPrices(pairs) {
  const results = new Map();
  const unique = [...new Set(pairs.map((p) => p.toUpperCase()))];
  await Promise.allSettled(
    unique.map(async (pair) => {
      try {
        results.set(pair, await getPrice(pair));
      } catch (err) {
        console.error(`[PriceService] Failed all exchanges for ${pair}: ${err.message}`);
        results.set(pair, null);
      }
    })
  );
  return results;
}

module.exports = { getPrice, getPrices };
