// commands/signal.js
const { SlashCommandBuilder } = require('discord.js');
const Signal = require('../models/Signal');
const { parseSignal } = require('../utils/signalParser');
const { getPrice } = require('../services/priceService');
const {
  buildSignalEmbed,
  buildPrivateSignalEmbed,
  buildErrorEmbed,
  buildSignalButtons,
  calcPercent,
} = require('../utils/embedBuilder');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('signal')
    .setDescription('Post a new trading signal')
    .addStringOption((opt) =>
      opt
        .setName('text')
        .setDescription('Raw signal text (pair, entry, SL, TP1, TP2…)')
        .setRequired(true)
    )
    .addAttachmentOption((opt) =>
      opt
        .setName('chart')
        .setDescription('Optional chart image')
        .setRequired(false)
    ),

  async execute(interaction) {
    // ⚡ MUST be first — before any async work
    await interaction.deferReply();

    try {
      const rawText = interaction.options.getString('text');
      const attachment = interaction.options.getAttachment('chart');

      const parsed = parseSignal(rawText);

      if (!parsed.isValid) {
        const errorList = parsed.errors.map((e) => `• ${e}`).join('\n');
        return interaction.editReply({
          embeds: [
            buildErrorEmbed(
              'Signal Parse Failed',
              `Could not parse your signal.\n\n${errorList}\n\n**Example:**\n\`\`\`\nBTCUSDT LONG 5x\nEntry: 66000\nSL: 64000\nTP1: 68000\nTP2: 70000\n\`\`\``
            ),
          ],
        });
      }

      // Fetch price
      let currentPriceData = null;
      try {
        currentPriceData = await getPrice(parsed.pair);
      } catch (err) {
        console.warn(`[Signal] Price fetch failed for ${parsed.pair}: ${err.message}`);
      }

      const pct = currentPriceData?.price
        ? (parsed.direction === 'LONG'
            ? ((currentPriceData.price - parsed.entryPrice) / parsed.entryPrice) * 100
            : ((parsed.entryPrice - currentPriceData.price) / parsed.entryPrice) * 100)
        : null;

      // Use attachment URL directly — Discord hosts it
      const imageUrl = attachment?.url || null;

      const signalDoc = new Signal({
        pair: parsed.pair,
        direction: parsed.direction,
        entryPrice: parsed.entryPrice,
        stopLoss: parsed.stopLoss,
        takeProfits: parsed.takeProfits.map((tp) => ({
          level: tp.level,
          price: tp.price,
          hit: false,
        })),
        leverage: parsed.leverage,
        rawInput: rawText,
        guildId: interaction.guildId,
        channelId: interaction.channelId,
        postedBy: interaction.user.id,
        postedByUsername: interaction.user.username,
        imageUrl,
        currentPrice: currentPriceData?.price || null,
        currentPriceSource: currentPriceData?.source || null,
        lastPriceCheck: currentPriceData ? new Date() : null,
        currentPercentMove: pct,
        currentLeveragedMove: pct !== null ? pct * parsed.leverage : null,
        status: 'ACTIVE',
      });

      await signalDoc.save();

      const embed = buildSignalEmbed(signalDoc);
      const buttons = buildSignalButtons(signalDoc._id);

      const sentMessage = await interaction.editReply({
        embeds: [embed],
        components: [buttons],
      });

      signalDoc.messageId = sentMessage.id;
      await signalDoc.save();

      console.log(`[Signal] Saved: ${signalDoc._id} (${parsed.pair} ${parsed.direction})`);

    } catch (err) {
      console.error('[Signal] Execute error:', err.message);
      try {
        await interaction.editReply({
          embeds: [buildErrorEmbed('Error', 'Something went wrong posting the signal.')],
        });
      } catch {}
    }
  },

  async handleButton(interaction) {
    // ⚡ MUST be first
    try {
      await interaction.deferReply({ flags: 64 });
    } catch (err) {
      console.warn('[Button] Defer failed — interaction expired:', err.message);
      return;
    }

    const customId = interaction.customId;
    const isStatus = customId.startsWith('signal_status_');
    const signalId = isStatus
      ? customId.replace('signal_status_', '')
      : customId.replace('get_signal_', '');

    try {
      const signal = await Signal.findById(signalId);

      if (!signal) {
        return interaction.editReply({
          embeds: [buildErrorEmbed('Not Found', 'This signal no longer exists.')],
        });
      }

      if (isStatus && ['ACTIVE', 'TP_PARTIAL'].includes(signal.status)) {
        try {
          const priceData = await getPrice(signal.pair);
          signal.currentPrice = priceData.price;
          signal.currentPriceSource = priceData.source;
          signal.currentPercentMove = calcPercent(signal.entryPrice, priceData.price, signal.direction);
          signal.currentLeveragedMove = signal.currentPercentMove * signal.leverage;
          signal.lastPriceCheck = new Date();
          await signal.save();
        } catch (e) {
          console.warn(`[Button] Price refresh failed: ${e.message}`);
        }
      }

      const embed = buildPrivateSignalEmbed(signal);
      return interaction.editReply({ embeds: [embed] });

    } catch (err) {
      console.error('[Button] Error:', err.message);
      try {
        return interaction.editReply({
          embeds: [buildErrorEmbed('Error', 'Failed to fetch signal. Please try again.')],
        });
      } catch {}
    }
  },
};