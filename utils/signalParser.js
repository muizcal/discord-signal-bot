// utils/signalParser.js

/**
 * Robust signal text parser.
 * Handles many real-world signal formats from Telegram channels, etc.
 *
 * Example inputs:
 *   BTCUSDT LONG 5x
 *   Entry: 42000
 *   SL: 40000
 *   TP1: 44000
 *   TP2: 46000
 *   TP3: 50000
 */

const DIRECTION_MAP = {
  buy: 'LONG',
  long: 'LONG',
  sell: 'SHORT',
  short: 'SHORT',
  'go long': 'LONG',
  'go short': 'SHORT',
};

function parseNumber(str) {
  if (!str) return null;
  // Remove commas, $, spaces
  const cleaned = String(str).replace(/[$,\s]/g, '');
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
}

function extractLeverage(text) {
  const match = text.match(/(\d+(?:\.\d+)?)\s*[xX×]/);
  return match ? parseFloat(match[1]) : 1;
}

function extractPair(text) {
  // Common patterns: BTCUSDT, BTC/USDT, BTC-USDT, BTC_USDT
  const patterns = [
    /\b([A-Z]{2,10}[/\-_]?USDT)\b/i,
    /\b([A-Z]{2,10}[/\-_]?USDC)\b/i,
    /\b([A-Z]{2,10}[/\-_]?BTC)\b/i,
    /\b([A-Z]{2,10}[/\-_]?ETH)\b/i,
    /\b([A-Z]{2,10}[/\-_]?BNB)\b/i,
    /\b([A-Z]{2,10}[/\-_]?USD)\b/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return match[1].toUpperCase().replace(/[-_/]/g, '');
    }
  }
  return null;
}

function extractDirection(text) {
  const lower = text.toLowerCase();
  for (const [keyword, direction] of Object.entries(DIRECTION_MAP)) {
    if (lower.includes(keyword)) return direction;
  }
  return null;
}

function extractEntry(text) {
  const patterns = [
    /entry[:\s]+([0-9,$.]+)/i,
    /enter[:\s]+([0-9,$.]+)/i,
    /buy[:\s]+([0-9,$.]+)/i,
    /price[:\s]+([0-9,$.]+)/i,
    /at[:\s]+([0-9,$.]+)/i,
    /entry\s+price[:\s]+([0-9,$.]+)/i,
  ];

  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const num = parseNumber(m[1]);
      if (num) return num;
    }
  }

  // Try to find a standalone number after pair + direction
  const lines = text.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    // Lines like "42000" or "Entry 42000"
    const standalone = trimmed.match(/^(?:entry\s*)?([0-9,$.]{4,})$/i);
    if (standalone) {
      const num = parseNumber(standalone[1]);
      if (num) return num;
    }
  }

  return null;
}

function extractStopLoss(text) {
  const patterns = [
    /stop[- ]?loss[:\s]+([0-9,$.]+)/i,
    /\bsl[:\s]+([0-9,$.]+)/i,
    /stop[:\s]+([0-9,$.]+)/i,
    /s\/l[:\s]+([0-9,$.]+)/i,
    /stoploss[:\s]+([0-9,$.]+)/i,
  ];

  for (const p of patterns) {
    const m = text.match(p);
    if (m) {
      const num = parseNumber(m[1]);
      if (num) return num;
    }
  }
  return null;
}

function extractTakeProfits(text) {
  const tps = [];

  // Match TP1: 44000, TP2: 46000, etc.
  const numberedPattern = /\btp\s*([0-9]+)[:\s]+([0-9,$.]+)/gi;
  let match;
  while ((match = numberedPattern.exec(text)) !== null) {
    const level = parseInt(match[1]);
    const price = parseNumber(match[2]);
    if (price) tps.push({ level, price });
  }

  // If no numbered TPs, look for plain TP: or Target:
  if (tps.length === 0) {
    const singlePatterns = [
      /\btp[:\s]+([0-9,$.]+)/i,
      /take[- ]?profit[:\s]+([0-9,$.]+)/i,
      /target[:\s]+([0-9,$.]+)/i,
      /\bt\.p\.[:\s]+([0-9,$.]+)/i,
    ];

    let level = 1;
    for (const p of singlePatterns) {
      const m = text.match(p);
      if (m) {
        const price = parseNumber(m[1]);
        if (price) {
          tps.push({ level: level++, price });
        }
      }
    }
  }

  // Sort by level
  tps.sort((a, b) => a.level - b.level);

  // Deduplicate by level
  const seen = new Set();
  return tps.filter((tp) => {
    if (seen.has(tp.level)) return false;
    seen.add(tp.level);
    return true;
  });
}

/**
 * Parse a raw signal string into structured data.
 * @param {string} rawText
 * @returns {{ pair, direction, entryPrice, stopLoss, takeProfits, leverage, errors }}
 */
function parseSignal(rawText) {
  const errors = [];
  const text = rawText.trim();

  const pair = extractPair(text);
  if (!pair) errors.push('Could not identify trading pair (e.g. BTCUSDT)');

  const direction = extractDirection(text);
  if (!direction) errors.push('Could not identify direction (BUY/SELL or LONG/SHORT)');

  const entryPrice = extractEntry(text);
  if (!entryPrice) errors.push('Could not identify entry price');

  const stopLoss = extractStopLoss(text);
  if (!stopLoss) errors.push('Could not identify Stop Loss (SL)');

  const takeProfits = extractTakeProfits(text);
  if (takeProfits.length === 0) errors.push('Could not identify any Take Profit levels (TP1, TP2…)');

  const leverage = extractLeverage(text);

  return {
    pair,
    direction,
    entryPrice,
    stopLoss,
    takeProfits,
    leverage,
    errors,
    isValid: errors.length === 0,
  };
}

module.exports = { parseSignal };
