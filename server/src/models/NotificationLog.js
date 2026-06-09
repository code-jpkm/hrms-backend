const mongoose = require('mongoose');

const notificationLogSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', index: true },
  channel: { type: String, enum: ['EMAIL', 'WHATSAPP'], required: true },
  to: String,
  subject: String,
  body: String,
  status: { type: String, enum: ['PENDING', 'SENT', 'FAILED', 'SKIPPED'], default: 'PENDING' },
  providerResponse: mongoose.Schema.Types.Mixed,
  error: String
}, { timestamps: true });

module.exports = mongoose.model('NotificationLog', notificationLogSchema);
