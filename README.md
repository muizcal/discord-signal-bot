# 🤖 Discord Trading Signal Bot

A production-ready Discord bot that posts, tracks, and auto-updates trading signals with real-time price monitoring across multiple exchanges.

---

## ✨ Features

- **`/signal`** — Post a trading signal with text + optional chart image
- **Smart parser** — Extracts pair, entry, SL, TP1–TPn, leverage, direction from freeform text
- **Multi-exchange price feed** — Binance → Bybit → KuCoin → CoinGecko fallback chain
- **Auto-alerts** — Posts TP hit / SL hit messages with P&L to the channel
- **MongoDB persistence** — Signals survive bot restarts
- **Live status button** — Ephemeral "Get Signal" button shows current price & P&L
- **5-second tracking loop** — Background worker monitors all active signals
- **Render.com ready** — `render.yaml` included for one-click deploy

---

## 📋 Prerequisites

- Node.js 18+
- MongoDB Atlas (free tier works)
- Discord Developer Application with a bot token

---

## 🚀 Quick Start

### 1. Clone & Install

```bash
git clone <your-repo>
cd discord-signal-bot
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env`:

```env
DISCORD_TOKEN=your_bot_token
DISCORD_CLIENT_ID=your_app_id
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/signals

# Optional: restrict to one guild for dev (instant command registration)
DISCORD_GUILD_ID=your_server_id
```

### 3. Deploy Slash Commands

```bash
node deploy-commands.js
```

> **Note:** Guild commands are instant. Global commands take ~1 hour.

### 4. Start the Bot

```bash
npm start
# or for dev with auto-reload:
npm run dev
```

---

## 📝 Signal Format

The parser supports many formats. Examples:

**Format 1 — Labeled fields:**
```
BTCUSDT LONG 5x
Entry: 42000
SL: 40000
TP1: 44000
TP2: 46000
TP3: 50000
```

**Format 2 — SHORT with leverage:**
```
ETHUSDT SHORT 10x
Entry 2800
Stop Loss 3000
TP1: 2600
TP2: 2400
```

**Format 3 — Compact:**
```
SOLUSDT BUY 3x Entry 180 SL 160 TP1 200 TP2 220
```

**Format 4 — Single TP:**
```
BNBUSDT LONG
Entry: 450
SL: 420
TP: 500
```

---

## 🤖 Commands

| Command | Description |
|---------|-------------|
| `/signal text:<signal>` | Post a new trading signal |
| `/signal text:<signal> chart:<image>` | Post signal with chart |
| `/signals` | List active signals (ephemeral) |
| `/signals filter:All` | List all signals |
| `/close id:<signal_id>` | Manually close a signal |

---

## 📊 Auto-Update Messages

When a TP or SL is hit, the bot posts to the channel:

```
🚀 TP1 HIT — BTCUSDT
📈 LONG · 5x Leverage
Target Price: $44,000
% Move: +4.76%
Leveraged P&L: +23.81%
```

```
❌ STOP LOSS HIT — BTCUSDT
📈 LONG · 5x Leverage
SL Price: $40,000
% Loss: -4.76%
Leveraged Loss: -23.81%
```

---

## 🗄️ Project Structure

```
discord-signal-bot/
├── index.js                 # Main entry point & Discord client
├── deploy-commands.js       # Register slash commands
├── render.yaml              # Render.com deployment config
├── .env.example
│
├── models/
│   └── Signal.js            # Mongoose schema
│
├── commands/
│   ├── signal.js            # /signal command + button handler
│   ├── list.js              # /signals command
│   └── close.js             # /close command
│
├── services/
│   ├── priceService.js      # Multi-exchange price fetcher
│   └── tracker.js           # Background price tracking loop
│
└── utils/
    ├── signalParser.js      # Raw text → structured signal
    └── embedBuilder.js      # Discord embed helpers
```

---

## ☁️ Deploy to Render

1. Push your code to GitHub
2. Go to [render.com](https://render.com) → **New Worker**
3. Connect your GitHub repo
4. Render will detect `render.yaml` automatically
5. Add environment variables in the Render dashboard:
   - `DISCORD_TOKEN`
   - `DISCORD_CLIENT_ID`
   - `MONGODB_URI`
6. Deploy!

> Use a **Worker** type (not Web Service) — the bot doesn't serve HTTP traffic.

---

## 🔒 Bot Permissions

Required Discord permissions:
- `Send Messages`
- `Read Message History`
- `Embed Links`
- `Attach Files`
- `Use Application Commands`

OAuth2 invite URL scopes: `bot`, `applications.commands`

---

## ⚙️ Configuration

| Variable | Default | Description |
|---|---|---|
| `PRICE_CHECK_INTERVAL` | `5000` | Price check frequency (ms) |
| `DISCORD_GUILD_ID` | *(unset)* | Set for guild commands (dev only) |
| `COINGECKO_API_KEY` | *(unset)* | Optional: higher rate limits |

---

## 🐞 Troubleshooting

**Commands not appearing:**
- Run `node deploy-commands.js` again
- For global commands, wait up to 1 hour
- Check `DISCORD_CLIENT_ID` is correct

**Bot not responding:**
- Verify `DISCORD_TOKEN` is valid
- Check bot has `Use Application Commands` permission in the server

**Price fetch failing:**
- Check the pair format (e.g., `BTCUSDT` not `BTC`)
- CoinGecko has rate limits on the free tier; add `COINGECKO_API_KEY`

**MongoDB connection issues:**
- Whitelist `0.0.0.0/0` in Atlas Network Access for Render
- Check `MONGODB_URI` format includes database name
