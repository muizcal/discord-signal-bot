// utils/embedBuilder.js
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const COLORS = {
  LONG: 0x00c853,
  SHORT: 0xff1744,
  TP_HIT: 0x00e676,
  SL_HIT: 0xff5252,
  ERROR: 0xf44336,
};

function formatPrice(price) {
  if (price >= 1000) return price.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (price >= 1) return price.toFixed(4);
  return price.toFixed(8);
}

function formatPercent(pct, leveraged = null) {
  if (pct === null || pct === undefined || isNaN(pct)) return 'N/A';
  const sign = pct >= 0 ? '+' : '';
  const base = `${sign}${pct.toFixed(2)}%`;
  if (leveraged !== null && leveraged !== undefined && !isNaN(leveraged)) {
    const levSign = leveraged >= 0 ? '+' : '';
    return `${base} (${levSign}${leveraged.toFixed(2)}% leveraged)`;
  }
  return base;
}

function calcPercent(entry, current, direction) {
  if (direction === 'LONG') return ((current - entry) / entry) * 100;
  return ((entry - current) / entry) * 100;
}

/**
 * PUBLIC teaser embed — hides ALL signal details
 * Community only sees this until they click the button
 */
function buildSignalEmbed(signal) {
  const tpsHit = signal.takeProfits.filter((tp) => tp.hit).length;
  const totalTps = signal.takeProfits.length;

  const statusMap = {
    ACTIVE: '🟢 ACTIVE',
    TP_PARTIAL: '🟡 PARTIAL TP HIT',
    TP_FULL: '✅ ALL TPs HIT',
    SL_HIT: '❌ STOP LOSS HIT',
    CLOSED: '⚪ CLOSED',
  };

  // Color based on direction but don't reveal it in text
  const color = signal.direction === 'LONG' ? COLORS.LONG : COLORS.SHORT;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle('🔒 New Trading Signal Available')
    .setDescription(
      `A new signal has been posted by **${signal.postedByUsername || 'Trader'}**.\n\n` +
      `**Status:** ${statusMap[signal.status] || signal.status}\n` +
      (totalTps > 0 && tpsHit > 0 ? `**TPs Hit:** ${tpsHit}/${totalTps}\n` : '') +
      `\n> Click **Reveal Signal** to see full details including pair, entry, SL and TPs.\n> Only you will see the revealed details.`
    )
    .setFooter({ text: `Signal ID: ${signal._id} · Click below to reveal` })
    .setTimestamp(signal.createdAt || new Date());

  return embed;
}

/**
 * PRIVATE full embed — shown only to user who clicks the button (ephemeral)
 */
function buildPrivateSignalEmbed(signal) {
  const isLong = signal.direction === 'LONG';
  const color = isLong ? COLORS.LONG : COLORS.SHORT;
  const dirLabel = isLong ? '📈 LONG' : '📉 SHORT';
  const leverageStr = signal.leverage > 1 ? ` · ${signal.leverage}x` : '';

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`🔓 ${signal.pair} ${dirLabel}${leverageStr}`)
    .setFooter({ text: `Signal ID: ${signal._id} · Only visible to you` })
    .setTimestamp(signal.createdAt || new Date());

  if (signal.rawInput) {
    embed.setDescription(`**📋 Raw Signal:**\n\`\`\`\n${signal.rawInput.slice(0, 900)}\n\`\`\``);
  }

  embed.addFields(
    { name: '📍 Entry Price', value: `\`$${formatPrice(signal.entryPrice)}\``, inline: true },
    { name: '🛑 Stop Loss', value: `\`$${formatPrice(signal.stopLoss)}\``, inline: true },
    { name: '⚡ Leverage', value: `\`${signal.leverage}x\``, inline: true }
  );

  const tpLines = signal.takeProfits.map((tp) => {
    const icon = tp.hit ? '✅' : '🎯';
    const hitNote = tp.hit ? ` *(HIT)*` : '';
    return `${icon} **TP${tp.level}:** \`$${formatPrice(tp.price)}\`${hitNote}`;
  });

  if (tpLines.length > 0) {
    embed.addFields({ name: '🎯 Take Profit Targets', value: tpLines.join('\n'), inline: false });
  }

  if (signal.currentPrice) {
    const pct = signal.currentPercentMove;
    const lev = signal.currentLeveragedMove;
    const pnlSign = (!pct || pct >= 0) ? '📈' : '📉';
    const pnlText = (pct !== null && pct !== undefined && !isNaN(pct))
      ? formatPercent(pct, lev)
      : 'Calculating…';
    embed.addFields({
      name: `${pnlSign} Current Price`,
      value: `\`$${formatPrice(signal.currentPrice)}\` — ${pnlText} *(${signal.currentPriceSource || 'unknown'})*`,
      inline: false,
    });
  }

  const statusMap = {
    ACTIVE: '🟢 ACTIVE',
    TP_PARTIAL: '🟡 PARTIAL TP HIT',
    TP_FULL: '✅ ALL TPs HIT',
    SL_HIT: '❌ STOP LOSS HIT',
    CLOSED: '⚪ CLOSED',
  };
  embed.addFields({ name: 'Status', value: statusMap[signal.status] || signal.status, inline: true });

  // Show image only in private reveal
  if (signal.imageUrl) {
    embed.setImage(signal.imageUrl);
  }

  return embed;
}

/**
 * TP hit alert — posted publicly to channel (no price details, just celebration)
 */
function buildTPHitEmbed(signal, tp) {
  const pctSign = tp.percentMove >= 0 ? '+' : '';
  const levSign = tp.leveragedPercent >= 0 ? '+' : '';

  return new EmbedBuilder()
    .setColor(COLORS.TP_HIT)
    .setTitle(`🚀 TP${tp.level} HIT`)
    .setDescription(`**${signal.direction === 'LONG' ? '📈 LONG' : '📉 SHORT'} · ${signal.leverage}x Leverage**`)
    .addFields(
      { name: '% Move', value: `\`${pctSign}${tp.percentMove.toFixed(2)}%\``, inline: true },
      { name: 'Leveraged P&L', value: `\`${levSign}${tp.leveragedPercent.toFixed(2)}%\``, inline: true }
    )
    .setFooter({ text: `Signal ID: ${signal._id}` })
    .setTimestamp();
}

/**
 * SL hit alert — posted publicly to channel
 */
function buildSLHitEmbed(signal, currentPrice) {
  const pct = calcPercent(signal.entryPrice, currentPrice, signal.direction);
  const leveraged = pct * signal.leverage;
  const sign = pct >= 0 ? '+' : '';
  const levSign = leveraged >= 0 ? '+' : '';

  return new EmbedBuilder()
    .setColor(COLORS.SL_HIT)
    .setTitle(`❌ STOP LOSS HIT`)
    .setDescription(`**${signal.direction === 'LONG' ? '📈 LONG' : '📉 SHORT'} · ${signal.leverage}x Leverage**`)
    .addFields(
      { name: '% Loss', value: `\`${sign}${pct.toFixed(2)}%\``, inline: true },
      { name: 'Leveraged Loss', value: `\`${levSign}${leveraged.toFixed(2)}%\``, inline: true }
    )
    .setFooter({ text: `Signal ID: ${signal._id}` })
    .setTimestamp();
}

function buildErrorEmbed(title, description) {
  return new EmbedBuilder()
    .setColor(COLORS.ERROR)
    .setTitle(`⚠️ ${title}`)
    .setDescription(description)
    .setTimestamp();
}

function buildSignalButtons(signalId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`get_signal_${signalId}`)
      .setLabel('🔓 Reveal Signal')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`signal_status_${signalId}`)
      .setLabel('📈 Live P&L')
      .setStyle(ButtonStyle.Secondary)
  );
}

module.exports = {
  buildSignalEmbed,
  buildPrivateSignalEmbed,
  buildTPHitEmbed,
  buildSLHitEmbed,
  buildErrorEmbed,
  buildSignalButtons,
  formatPrice,
  formatPercent,
  calcPercent,
};