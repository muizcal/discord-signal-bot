// commands/list.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const Signal = require('../models/Signal');
const { formatPrice, formatPercent } = require('../utils/embedBuilder');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('signals')
    .setDescription('View trading signals')
    .addStringOption((opt) =>
      opt
        .setName('filter')
        .setDescription('Filter by status')
        .setRequired(false)
        .addChoices(
          { name: '🟢 Active', value: 'ACTIVE' },
          { name: '🟡 Partial TP', value: 'TP_PARTIAL' },
          { name: '✅ All TPs Hit', value: 'TP_FULL' },
          { name: '❌ SL Hit', value: 'SL_HIT' },
          { name: '📋 All', value: 'ALL' }
        )
    ),

  async execute(interaction) {
    await interaction.deferReply({ flags: 64 });

    const filter = interaction.options.getString('filter') || 'ACTIVE';
    const query = { guildId: interaction.guildId };
    if (filter !== 'ALL') query.status = filter;

    const signals = await Signal.find(query).sort({ createdAt: -1 }).limit(20);

    if (signals.length === 0) {
      return interaction.editReply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x448aff)
            .setTitle('📋 Trading Signals')
            .setDescription(`No signals found for filter: **${filter}**`)
            .setTimestamp(),
        ],
      });
    }

    const statusIcons = {
      ACTIVE: '🟢',
      TP_PARTIAL: '🟡',
      TP_FULL: '✅',
      SL_HIT: '❌',
      CLOSED: '⚪',
    };

    const dirIcons = { LONG: '📈', SHORT: '📉' };

    const lines = signals.map((s) => {
      const status = statusIcons[s.status] || '❓';
      const dir = dirIcons[s.direction] || '';
      const tpsHit = s.takeProfits.filter((tp) => tp.hit).length;
      const totalTps = s.takeProfits.length;
      const pnl =
        s.currentPercentMove !== null
          ? ` · ${s.currentPercentMove >= 0 ? '+' : ''}${s.currentPercentMove.toFixed(1)}%`
          : '';
      return `${status} ${dir} **${s.pair}** · Entry \`$${formatPrice(s.entryPrice)}\` · TPs: ${tpsHit}/${totalTps}${pnl}`;
    });

    const embed = new EmbedBuilder()
      .setColor(0x448aff)
      .setTitle(`📋 Trading Signals (${filter})`)
      .setDescription(lines.join('\n'))
      .setFooter({ text: `Showing ${signals.length} most recent signals` })
      .setTimestamp();

    return interaction.editReply({ embeds: [embed] });
  },
};