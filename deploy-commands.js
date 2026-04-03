// deploy-commands.js
require('dotenv').config();
const { REST, Routes } = require('discord.js');

const commands = [
  require('./commands/signal').data.toJSON(),
  require('./commands/list').data.toJSON(),
  require('./commands/close').data.toJSON(),
];

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);

(async () => {
  try {
    console.log(`Deploying ${commands.length} slash commands…`);

    const guildId = process.env.DISCORD_GUILD_ID;
    let data;

    if (guildId) {
      // Guild-scoped (instant, good for development)
      data = await rest.put(
        Routes.applicationGuildCommands(process.env.DISCORD_CLIENT_ID, guildId),
        { body: commands }
      );
      console.log(`✅ Deployed ${data.length} guild commands to guild ${guildId}`);
    } else {
      // Global (takes ~1 hour to propagate)
      data = await rest.put(
        Routes.applicationCommands(process.env.DISCORD_CLIENT_ID),
        { body: commands }
      );
      console.log(`✅ Deployed ${data.length} global commands`);
    }
  } catch (error) {
    console.error('❌ Deploy failed:', error);
    process.exit(1);
  }
})();
