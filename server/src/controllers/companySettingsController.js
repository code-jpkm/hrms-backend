const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/apiError');
const Tenant = require('../models/Tenant');
const RuleAudit = require('../models/RuleAudit');

function sanitizeSite(site = {}) {
  const name = String(site.name || '').trim();
  if (!name) throw new ApiError(400, 'Site name is required');
  const lat = Number(site.lat);
  const lng = Number(site.lng);
  const radiusMeters = Number(site.radiusMeters || 250);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ApiError(400, `Invalid latitude for ${name}`);
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw new ApiError(400, `Invalid longitude for ${name}`);
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) throw new ApiError(400, `Invalid radius for ${name}`);
  return {
    name,
    lat,
    lng,
    radiusMeters,
    type: ['OFFICE', 'FACTORY', 'OTHER'].includes(String(site.type || '').toUpperCase()) ? String(site.type).toUpperCase() : 'OFFICE',
    active: site.active !== false,
    address: site.address || ''
  };
}

exports.getCompanySettings = asyncHandler(async (req, res) => {
  const tenant = await Tenant.findById(req.tenantId).lean();
  if (!tenant) throw new ApiError(404, 'Tenant not found');
  res.json({
    tenant: {
      _id: tenant._id,
      name: tenant.name,
      code: tenant.code,
      status: tenant.status,
      sites: tenant.sites || [],
      salarySlipFormat: tenant.salarySlipFormat || {}
    }
  });
});

exports.saveGeofenceSites = asyncHandler(async (req, res) => {
  const { sites = [] } = req.body;
  if (!Array.isArray(sites)) throw new ApiError(400, 'sites must be an array');
  const tenant = await Tenant.findById(req.tenantId);
  if (!tenant) throw new ApiError(404, 'Tenant not found');
  const before = { sites: tenant.sites?.map((s) => s.toObject?.() || s) || [] };
  tenant.sites = sites.map(sanitizeSite);
  await tenant.save();
  await RuleAudit.create({
    tenantId: req.tenantId,
    module: 'COMPANY_SETTINGS',
    action: 'SAVE_GEOFENCE_SITES',
    targetId: String(tenant._id),
    before,
    after: { sites: tenant.sites.map((s) => s.toObject?.() || s) },
    reason: req.body.reason || 'Updated office/factory geofence sites',
    changedBy: req.user._id
  });
  res.json({ sites: tenant.sites });
});
