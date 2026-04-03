// services/tracker.js
const Signal = require('../models/Signal');
const { getPrices } = require('./priceService');
const {
  buildTPHitEmbed,
  buildSLHitEmbed,
  buildSignalEmbed,
  buildSignalButtons,
  calcPercent,
} = require('../utils/embedBuilder');

let client = null;
let isRunning = false;
let intervalHandle = null;

const INTERVAL_MS = parseInt(process.env.PRICE_CHECK_INTERVAL) || 5000;


function init(discordClient) {
  client = discordClient;
  console.log('[Tracker] Initialized with Discord client');
}

function start() {
  if (isRunning) return;
  isRunning = true;
  console.log(`[Tracker] Starting price tracking loop (every ${INTERVAL_MS}ms)`);
  intervalHandle = setInterval(tick, INTERVAL_MS);
  setTimeout(tick, 2000);
}

function stop() {
  if (intervalHandle) clearInterval(intervalHandle);
  isRunning = false;
  console.log('[Tracker] Stopped');
}

async function tick() {
  try {
    const activeSignals = await Signal.find({ status: { $in: ['ACTIVE', 'TP_PARTIAL'] } });

    if (activeSignals.length === 0) return;

    const pairs = [...new Set(activeSignals.map((s) => s.pair))];
    const priceMap = await getPrices(pairs);

    await Promise.allSettled(activeSignals.map((signal) => processSignal(signal, priceMap)));
  } catch (err) {
    console.error('[Tracker] Tick error:', err.message);
  }
}

async function processSignal(signal, priceMap) {
  const priceData = priceMap.get(signal.pair);
  if (!priceData) {
    console.warn(`[Tracker] No price data for ${signal.pair}`);
    return;
  }

  const { price: currentPrice, source } = priceData;
  const percentMove = calcPercent(signal.entryPrice, currentPrice, signal.direction);
  const leveragedMove = percentMove * signal.leverage;

  signal.currentPrice = currentPrice;
  signal.currentPriceSource = source;
  signal.lastPriceCheck = new Date();
  signal.currentPercentMove = percentMove;
  signal.currentLeveragedMove = leveragedMove;

  if (signal.peakPercentMove === null || percentMove > signal.peakPercentMove) {
    signal.peakPercentMove = percentMove;
  }

  if (!signal.slAlertSent && isStopLossHit(signal, currentPrice)) {
    signal.status = 'SL_HIT';
    signal.slAlertSent = true;
    signal.closedAt = new Date();
    await signal.save();
    await sendSLAlert(signal, currentPrice);
    await updateSignalMessage(signal);
    return;
  }

  let anyTPHit = false;
  for (const tp of signal.takeProfits) {
    if (!tp.hit && isTPHit(signal, currentPrice, tp.price)) {
      const tpPct = calcPercent(signal.entryPrice, tp.price, signal.direction);
      const tpLeveraged = tpPct * signal.leverage;
      tp.hit = true;
      tp.hitAt = new Date();
      tp.percentMove = tpPct;
      tp.leveragedPercent = tpLeveraged;
      anyTPHit = true;
      await sendTPAlert(signal, tp);
    }
  }

  if (anyTPHit) {
    const allHit = signal.takeProfits.every((tp) => tp.hit);
    signal.status = allHit ? 'TP_FULL' : 'TP_PARTIAL';
    if (allHit) signal.closedAt = new Date();
  }

  await signal.save();

  if (anyTPHit) {
    await updateSignalMessage(signal);
  }
}

function isStopLossHit(signal, currentPrice) {
  if (signal.direction === 'LONG') return currentPrice <= signal.stopLoss;
  return currentPrice >= signal.stopLoss;
}

function isTPHit(signal, currentPrice, tpPrice) {
  if (signal.direction === 'LONG') return currentPrice >= tpPrice;
  return currentPrice <= tpPrice;
}

async function sendTPAlert(signal, tp) {
  try {
    const channel = await getChannel(signal.channelId, signal.guildId);
    if (!channel) return;
    const embed = buildTPHitEmbed(signal, tp);
    await channel.send({ embeds: [embed] });
    console.log(`[Tracker] TP${tp.level} alert sent for ${signal.pair}`);
  } catch (err) {
    console.error(`[Tracker] Failed to send TP${tp.level} alert: ${err.message}`);
  }
}

async function sendSLAlert(signal, currentPrice) {
  try {
    const channel = await getChannel(signal.channelId, signal.guildId);
    if (!channel) return;
    const embed = buildSLHitEmbed(signal, currentPrice);
    await channel.send({ embeds: [embed] });
    console.log(`[Tracker] SL alert sent for ${signal.pair}`);
  } catch (err) {
    console.error(`[Tracker] Failed to send SL alert: ${err.message}`);
  }
}

async function updateSignalMessage(signal) {
  if (!signal.messageId) return;
  try {
    const channel = await getChannel(signal.channelId, signal.guildId);
    if (!channel) return;
    const message = await channel.messages.fetch(signal.messageId).catch(() => null);
    if (!message) return;
    const embed = buildSignalEmbed(signal);
    const buttons = ['ACTIVE', 'TP_PARTIAL'].includes(signal.status)
      ? buildSignalButtons(signal._id)
      : null;
    await message.edit({
      embeds: [embed],
      components: buttons ? [buttons] : [],
    });
  } catch (err) {
    console.error(`[Tracker] Failed to update signal message: ${err.message}`);
  }
}

async function getChannel(channelId, guildId) {
  try {
    const guild = await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) return null;
    return await guild.channels.fetch(channelId).catch(() => null);
  } catch {
    return null;
  }
}

module.exports = { init, start, stop, tick };