const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const BiometricDevice = require('../models/BiometricDevice');
const RawPunchLog = require('../models/RawPunchLog');
const { syncDevice, syncAllDevices, importBiometricLogs, testDeviceConnection } = require('../services/biometricService');

exports.listDevices = asyncHandler(async (req, res) => {
  const devices = await BiometricDevice.find({ tenantId: req.tenantId }).sort('name');
  res.json({ devices });
});

exports.createDevice = asyncHandler(async (req, res) => {
  if ((req.body.mode || 'PUSH') === 'PUSH' && !req.body.apiToken) {
    throw new ApiError(400, 'PUSH mode requires API Token. This token must match the DEVICE_TOKEN in the factory/office bridge .env file.');
  }
  const device = await BiometricDevice.create({ ...req.body, tenantId: req.tenantId });
  res.status(201).json({ device });
});

exports.updateDevice = asyncHandler(async (req, res) => {
  if (req.body.mode === 'PUSH' && !req.body.apiToken) {
    throw new ApiError(400, 'PUSH mode requires API Token. This token must match the DEVICE_TOKEN in the factory/office bridge .env file.');
  }
  const device = await BiometricDevice.findOneAndUpdate({ _id: req.params.id, tenantId: req.tenantId }, req.body, { new: true });
  if (!device) throw new ApiError(404, 'Biometric device not found');
  res.json({ device });
});

exports.syncOne = asyncHandler(async (req, res) => {
  const device = await BiometricDevice.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!device) throw new ApiError(404, 'Biometric device not found');
  const result = await syncDevice(device);
  res.json(result);
});

exports.syncAll = asyncHandler(async (req, res) => {
  const results = await syncAllDevices({ tenantId: req.tenantId, force: true });
  res.json({ results });
});

exports.rawPunches = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 100), 500);
  const q = { tenantId: req.tenantId };
  if (req.query.deviceId) q.deviceId = req.query.deviceId;
  if (req.query.employeeId) q.employeeId = req.query.employeeId;
  const punches = await RawPunchLog.find(q).populate('employeeId', 'employeeCode firstName lastName').sort('-timestamp').limit(limit);
  res.json({ punches });
});

exports.importManualLogs = asyncHandler(async (req, res) => {
  const device = req.body.deviceMongoId ? await BiometricDevice.findOne({ _id: req.body.deviceMongoId, tenantId: req.tenantId }) : null;
  const logs = req.body.logs || req.body.data || [];
  if (!Array.isArray(logs) || !logs.length) throw new ApiError(400, 'logs array is required');
  const result = await importBiometricLogs({ tenantId: req.tenantId, logs, device });
  res.status(201).json(result);
});


function extractDeviceToken(req) {
  const auth = req.headers.authorization || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  return req.headers['x-device-token'] || req.headers['x-bridge-token'] || bearer || req.query.token || '';
}

exports.publicPush = asyncHandler(async (req, res) => {
  const token = extractDeviceToken(req);
  if (!token) throw new ApiError(401, 'Device token is required');
  const device = await BiometricDevice.findOne({ deviceId: req.params.deviceId, apiToken: token, enabled: true });
  if (!device) throw new ApiError(401, 'Invalid device/token or disabled biometric device');
  const logs = req.body.logs || req.body.data || req.body.attendance || [];
  if (device.mode !== 'PUSH') {
    // Keep backward compatibility, but record that this device is receiving pushed data.
    device.mode = 'PUSH';
  }
  if (!Array.isArray(logs) || !logs.length) throw new ApiError(400, 'logs array is required');
  const result = await importBiometricLogs({ tenantId: device.tenantId, logs, device });
  device.lastSyncAt = new Date();
  device.lastSuccessAt = new Date();
  device.lastError = '';
  device.lastImportedCount = result.imported;
  device.status = 'OK';
  await device.save();
  res.status(201).json({ ok: true, deviceId: device.deviceId, ...result });
});

exports.testDevice = asyncHandler(async (req, res) => {
  const device = await BiometricDevice.findOne({ _id: req.params.id, tenantId: req.tenantId });
  if (!device) throw new ApiError(404, 'Biometric device not found');
  const result = await testDeviceConnection(device);
  res.json(result);
});
