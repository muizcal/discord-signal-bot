// index.js
require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Collection,
  Events,
} = require('discord.js');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');

// ── Validate required env vars ───────────────────────────────────────────────
const REQUIRED_ENV = ['DISCORD_TOKEN', 'DISCORD_CLIENT_ID', 'MONGODB_URI'];
for (const key of REQUIRED_ENV) {
  if (!process.env[key]) {
    console.error(`❌ Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

// ── Discord client ───────────────────────────────────────────────────────────
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
  ],
});

// ── Load commands ────────────────────────────────────────────────────────────
client.commands = new Collection();
const commandsPath = path.join(__dirname, 'commands');
const commandFiles = fs.readdirSync(commandsPath).filter((f) => f.endsWith('.js'));

for (const file of commandFiles) {
  const command = require(path.join(commandsPath, file));
  if (command.data && command.execute) {
    client.commands.set(command.data.name, command);
    console.log(`[Commands] Loaded: /${command.data.name}`);
  }
}

// ── Database connection ──────────────────────────────────────────────────────
async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });

  // Register model AFTER connection is established
  require('./models/Signal');
  console.log('✅ MongoDB connected + Signal model registered');
}

// ── Event: Ready ─────────────────────────────────────────────────────────────
client.once(Events.ClientReady, async (c) => {
  console.log(`✅ Discord bot ready: ${c.user.tag}`);

  // Start tracker AFTER bot is ready AND DB is connected
  const tracker = require('./services/tracker');
  tracker.init(client);
  tracker.start();
});

// ── Event: Interaction ────────────────────────────────────────────────────────
client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (!command) return;
      await command.execute(interaction);
      return;
    }

    if (interaction.isButton()) {
      const customId = interaction.customId;
      if (customId.startsWith('get_signal_') || customId.startsWith('signal_status_')) {
        const signalCommand = client.commands.get('signal');
        if (signalCommand?.handleButton) {
          await signalCommand.handleButton(interaction);
        }
        return;
      }
    }
  } catch (err) {
    console.error('[Interactions] Error:', err);
    const errorMsg = { content: '⚠️ An error occurred. Please try again.', flags: 64 };
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(errorMsg);
      } else {
        await interaction.reply(errorMsg);
      }
    } catch {}
  }
});

// ── Graceful shutdown ────────────────────────────────────────────────────────
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

async function shutdown() {
  console.log('[Bot] Shutting down gracefully…');
  const tracker = require('./services/tracker');
  tracker.stop();
  await mongoose.connection.close();
  client.destroy();
  process.exit(0);
}

mongoose.connection.on('disconnected', () => {
  console.warn('[DB] MongoDB disconnected. Attempting reconnect…');
});
mongoose.connection.on('reconnected', () => {
  console.log('[DB] MongoDB reconnected');
});

// ── Boot ─────────────────────────────────────────────────────────────────────
(async () => {
  try {
    await connectDB();
    await client.login(process.env.DISCORD_TOKEN);
  } catch (err) {
    console.error('❌ Boot failed:', err.message);
    process.exit(1);
  }
})();