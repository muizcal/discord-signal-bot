// commands/close.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const Signal = require('../models/Signal');
const { buildErrorEmbed } = require('../utils/embedBuilder');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('close')
    .setDescription('Manually close an active signal')
    .addStringOption((opt) =>
      opt
        .setName('id')
        .setDescription('Signal ID (from the signal footer)')
        .setRequired(true)
    ),

  async execute(interaction) {
    await interaction.deferReply({ flags: 64 });

    const id = interaction.options.getString('id').trim();

    let signal;
    try {
      signal = await Signal.findById(id);
    } catch {
      return interaction.editReply({
        embeds: [buildErrorEmbed('Invalid ID', 'That does not look like a valid signal ID.')],
      });
    }

    if (!signal) {
      return interaction.editReply({
        embeds: [buildErrorEmbed('Not Found', 'No signal found with that ID.')],
      });
    }

    if (signal.guildId !== interaction.guildId) {
      return interaction.editReply({
        embeds: [buildErrorEmbed('Forbidden', 'That signal belongs to a different server.')],
      });
    }

    if (['SL_HIT', 'TP_FULL', 'CLOSED'].includes(signal.status)) {
      return interaction.editReply({
        embeds: [buildErrorEmbed('Already Closed', `Signal is already in status: **${signal.status}**`)],
      });
    }

    signal.status = 'CLOSED';
    signal.closedAt = new Date();
    await signal.save();

    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x9e9e9e)
          .setTitle('⚪ Signal Closed')
          .setDescription(`Signal **${signal.pair} ${signal.direction}** has been manually closed.`)
          .addFields({ name: 'Signal ID', value: `\`${signal._id}\`` })
          .setTimestamp(),
      ],
    });
  },
};