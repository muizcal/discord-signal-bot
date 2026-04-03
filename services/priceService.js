// services/priceService.js
const axios = require('axios');

// ─── Axios instance with timeout & retries ───────────────────────────────────
const http = axios.create({ timeout: 8000 });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, retries = 3, delay = 1000) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === retries) throw err;
      console.warn(`[PriceService] Attempt ${attempt} failed: ${err.message}. Retrying in ${delay}ms…`);
      await sleep(delay * attempt);
    }
  }
}

// ─── Normalize symbol across exchanges ───────────────────────────────────────
function normalizePair(pair, exchange) {
  const p = pair.toUpperCase().replace(/[-_/]/g, '');
  switch (exchange) {
    case 'binance':
      return p; // BTCUSDT
    case 'bybit':
      return p; // BTCUSDT
    case 'kucoin': {
      // KuCoin uses BTC-USDT format
      const stable = ['USDT', 'USDC', 'BTC', 'ETH', 'BNB'];
      for (const s of stable) {
        if (p.endsWith(s)) return `${p.slice(0, -s.length)}-${s}`;
      }
      return p;
    }
    case 'coingecko': {
      // CoinGecko needs coin id — we'll search by symbol
      return p.replace('USDT', '').replace('USDC', '').toLowerCase();
    }
    default:
      return p;
  }
}

// ─── Exchange fetchers ────────────────────────────────────────────────────────

async function fetchBinance(pair) {
  const symbol = normalizePair(pair, 'binance');
  const url = `https://api.binance.com/api/v3/ticker/price?symbol=${symbol}`;
  const { data } = await http.get(url);
  if (!data?.price) throw new Error('No price in Binance response');
  return { price: parseFloat(data.price), source: 'Binance' };
}

async function fetchBybit(pair) {
  const symbol = normalizePair(pair, 'bybit');
  const url = `https://api.bybit.com/v5/market/tickers?category=spot&symbol=${symbol}`;
  const { data } = await http.get(url);
  const item = data?.result?.list?.[0];
  if (!item?.lastPrice) throw new Error('No price in Bybit response');
  return { price: parseFloat(item.lastPrice), source: 'Bybit' };
}

async function fetchKuCoin(pair) {
  const symbol = normalizePair(pair, 'kucoin');
  const url = `https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=${symbol}`;
  const { data } = await http.get(url);
  if (!data?.data?.price) throw new Error('No price in KuCoin response');
  return { price: parseFloat(data.data.price), source: 'KuCoin' };
}

async function fetchCoinGecko(pair) {
  const coinId = normalizePair(pair, 'coingecko');
  const apiKey = process.env.COINGECKO_API_KEY;
  const headers = apiKey ? { 'x-cg-demo-api-key': apiKey } : {};

  // First try direct id
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${coinId}&vs_currencies=usd`;
  const { data } = await http.get(url, { headers });

  if (data?.[coinId]?.usd) {
    return { price: data[coinId].usd, source: 'CoinGecko' };
  }

  // Fallback: search by symbol
  const searchUrl = `https://api.coingecko.com/api/v3/search?query=${coinId}`;
  const searchRes = await http.get(searchUrl, { headers });
  const coin = searchRes.data?.coins?.[0];
  if (!coin) throw new Error(`CoinGecko: coin not found for ${pair}`);

  const priceUrl = `https://api.coingecko.com/api/v3/simple/price?ids=${coin.id}&vs_currencies=usd`;
  const priceRes = await http.get(priceUrl, { headers });
  const price = priceRes.data?.[coin.id]?.usd;
  if (!price) throw new Error('No price in CoinGecko response');

  return { price, source: 'CoinGecko' };
}

// ─── Main price fetcher with exchange fallback ────────────────────────────────

const FETCHERS = [
  { name: 'Binance', fn: fetchBinance },
  { name: 'Bybit', fn: fetchBybit },
  { name: 'KuCoin', fn: fetchKuCoin },
  { name: 'CoinGecko', fn: fetchCoinGecko },
];

/**
 * Fetch current price for a trading pair.
 * Tries Binance → Bybit → KuCoin → CoinGecko
 * @param {string} pair - e.g. "BTCUSDT"
 * @returns {{ price: number, source: string }}
 */
async function getPrice(pair) {
  const errors = [];

  for (const { name, fn } of FETCHERS) {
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
 * @param {string[]} pairs
 * @returns {Map<string, { price: number, source: string }>}
 */
async function getPrices(pairs) {
  const results = new Map();
  const uniquePairs = [...new Set(pairs.map((p) => p.toUpperCase()))];

  await Promise.allSettled(
    uniquePairs.map(async (pair) => {
      try {
        const result = await getPrice(pair);
        results.set(pair, result);
      } catch (err) {
        console.error(`[PriceService] Failed to fetch ${pair}: ${err.message}`);
        results.set(pair, null);
      }
    })
  );

  return results;
}

module.exports = { getPrice, getPrices };
