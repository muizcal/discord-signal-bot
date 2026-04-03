// models/Signal.js
const mongoose = require('mongoose');

const TakeProfitSchema = new mongoose.Schema({
  level: { type: Number, required: true },
  price: { type: Number, required: true },
  hit: { type: Boolean, default: false },
  hitAt: { type: Date, default: null },
  percentMove: { type: Number, default: null },
  leveragedPercent: { type: Number, default: null },
});

const SignalSchema = new mongoose.Schema(
  {
    pair: { type: String, required: true, uppercase: true, trim: true },
    direction: {
      type: String,
      required: true,
      enum: ['LONG', 'SHORT'],
      uppercase: true,
    },
    entryPrice: { type: Number, required: true },
    stopLoss: { type: Number, required: true },
    takeProfits: [TakeProfitSchema],
    leverage: { type: Number, default: 1 },
    status: {
      type: String,
      enum: ['ACTIVE', 'TP_PARTIAL', 'TP_FULL', 'SL_HIT', 'CLOSED', 'ERROR'],
      default: 'ACTIVE',
    },
    rawInput: { type: String },
    guildId: { type: String, required: true },
    channelId: { type: String, required: true },
    messageId: { type: String, default: null },
    postedBy: { type: String, required: true },
    postedByUsername: { type: String },
    imageUrl: { type: String, default: null },
    currentPrice: { type: Number, default: null },
    currentPriceSource: { type: String, default: null },
    lastPriceCheck: { type: Date, default: null },
    currentPercentMove: { type: Number, default: null },
    currentLeveragedMove: { type: Number, default: null },
    peakPercentMove: { type: Number, default: null },
    slAlertSent: { type: Boolean, default: false },
    closedAt: { type: Date, default: null },
    notes: { type: String, default: null },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

SignalSchema.virtual('tpsHit').get(function () {
  return this.takeProfits.filter((tp) => tp.hit).length;
});

SignalSchema.virtual('totalTps').get(function () {
  return this.takeProfits.length;
});

SignalSchema.index({ status: 1 });
SignalSchema.index({ guildId: 1, channelId: 1 });
SignalSchema.index({ pair: 1, status: 1 });
SignalSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Signal', SignalSchema);
