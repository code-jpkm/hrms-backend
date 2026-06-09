const mongoose = require('mongoose');

const biometricDeviceSchema = new mongoose.Schema({
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
  name: { type: String, required: true, trim: true },
  vendor: { type: String, enum: ['ESSL', 'ZKTECO', 'OTHER'], default: 'ESSL' },
  deviceId: { type: String, required: true, trim: true },
  serialNumber: String,
  locationName: { type: String, required: true, trim: true },
  ip: String,
  port: { type: Number, default: 4370 },
  mode: { type: String, enum: ['PUSH', 'HTTP_PULL', 'ZKTECO_DIRECT', 'MANUAL_JSON', 'MOCK'], default: 'PUSH' },
  apiUrl: String,
  apiToken: String,
  enabled: { type: Boolean, default: true },
  syncEveryMinutes: { type: Number, default: 5 },
  timezoneOffsetMinutes: { type: Number, default: 330 },
  lastSyncAt: Date,
  lastSuccessAt: Date,
  lastError: String,
  lastImportedCount: { type: Number, default: 0 },
  status: { type: String, enum: ['READY', 'SYNCING', 'OK', 'ERROR', 'DISABLED'], default: 'READY' },
  notes: String
}, { timestamps: true });

biometricDeviceSchema.index({ tenantId: 1, deviceId: 1 }, { unique: true });
module.exports = mongoose.model('BiometricDevice', biometricDeviceSchema);
