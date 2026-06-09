function roundMoney(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function asPercent(value, fallback) {
  const n = Number(value ?? fallback ?? 0);
  return n > 1 ? n / 100 : n;
}

function masterEarnings(master) {
  const e = master?.earnings || {};
  return {
    basic: Number(e.basic || 0),
    hra: Number(e.hra || 0),
    conveyance: Number(e.conveyance || 0),
    specialAllowance: Number(e.specialAllowance || 0),
    otherEarnings: Number(e.otherEarnings || 0)
  };
}

function masterDeductions(master) {
  const d = master?.deductions || {};
  return {
    pf: Number(d.pf || 0),
    esi: Number(d.esi || 0),
    ptax: Number(d.ptax || 0),
    otherDeductions: Number(d.otherDeductions || 0)
  };
}

function salaryTotals(employee, salaryMaster) {
  if (salaryMaster) {
    const earnings = masterEarnings(salaryMaster);
    const gross = Number(salaryMaster.grossSalary || 0) || earnings.basic + earnings.hra + earnings.conveyance + earnings.specialAllowance + earnings.otherEarnings;
    return { basic: earnings.basic, gross, earnings };
  }
  const basic = Number(employee.salary?.basic || 0);
  const hra = Number(employee.salary?.hra || 0);
  const conveyance = Number(employee.salary?.conveyance || 0);
  const specialAllowance = Number(employee.salary?.specialAllowance || 0);
  const allowances = Number(employee.salary?.allowances || 0);
  const gross = Number(employee.salary?.gross || 0) || basic + hra + conveyance + specialAllowance + allowances;
  return { basic, gross, earnings: { basic, hra, conveyance, specialAllowance, otherEarnings: allowances } };
}

function baseAmount(employee, base, salaryMaster) {
  const { basic, gross } = salaryTotals(employee, salaryMaster);
  return base === 'BASIC' ? basic : gross;
}

function calculateStatutoryDeductions({ employee, rule, salaryMaster }) {
  if (salaryMaster?.calculationMode !== 'RULE_BASED_DEDUCTIONS') {
    const manual = masterDeductions(salaryMaster);
    if (salaryMaster) {
      return {
        pf: roundMoney(manual.pf),
        esi: roundMoney(manual.esi),
        ptax: roundMoney(manual.ptax),
        custom: manual.otherDeductions ? { Other: roundMoney(manual.otherDeductions) } : {},
        otherDeductions: roundMoney(manual.otherDeductions),
        total: roundMoney(manual.pf + manual.esi + manual.ptax + manual.otherDeductions)
      };
    }
  }

  const { basic, gross } = salaryTotals(employee, salaryMaster);
  const pfRule = rule?.pf || {};
  const esiRule = rule?.esi || {};
  const ptaxRule = rule?.ptax || {};

  const pfRawBase = pfRule.calculationBase === 'GROSS' ? gross : basic;
  const pfBase = pfRule.applyWageCap === false || !pfRule.wageCap ? pfRawBase : Math.min(pfRawBase, Number(pfRule.wageCap || 0));
  const pf = pfRule.enabled === false ? 0 : pfBase * asPercent(pfRule.employeePercent, 0.12);

  const esiRawBase = esiRule.calculationBase === 'BASIC' ? basic : gross;
  const esiApplicable = esiRule.enabled !== false && (!esiRule.grossCap || gross <= Number(esiRule.grossCap));
  const esi = esiApplicable ? esiRawBase * asPercent(esiRule.employeePercent, 0.0075) : 0;

  let ptax = 0;
  if (ptaxRule.enabled !== false) {
    const slabs = ptaxRule.slabs || [];
    const matched = slabs.find((slab) => gross >= Number(slab.from || 0) && gross <= Number(slab.to || Number.MAX_SAFE_INTEGER));
    ptax = matched ? Number(matched.amount || 0) : Number(ptaxRule.defaultAmount || 0);
  }

  const custom = {};
  let customTotal = 0;
  for (const item of rule?.customDeductions || []) {
    if (item.enabled === false || !item.name) continue;
    const amount = Number(item.amount || 0) + baseAmount(employee, item.calculationBase, salaryMaster) * asPercent(item.percent, 0);
    custom[item.name] = roundMoney(amount);
    customTotal += amount;
  }

  return {
    pf: roundMoney(pf),
    esi: roundMoney(esi),
    ptax: roundMoney(ptax),
    custom,
    otherDeductions: roundMoney(customTotal),
    total: roundMoney(pf + esi + ptax + customTotal)
  };
}

function calculateCustomEarnings({ employee, rule, salaryMaster }) {
  const custom = {};
  let total = 0;
  for (const item of rule?.customEarnings || []) {
    if (item.enabled === false || !item.name) continue;
    const amount = Number(item.amount || 0) + baseAmount(employee, item.calculationBase, salaryMaster) * asPercent(item.percent, 0);
    custom[item.name] = roundMoney(amount);
    total += amount;
  }
  return { custom, total: roundMoney(total) };
}

function calculateSalary({ employee, attendanceStats, rule, salaryMaster }) {
  const totals = salaryTotals(employee, salaryMaster);
  const gross = Number(totals.gross || 0);
  const workingDays = Math.max(Number(attendanceStats.workingDays || 0), 1);
  const payableDays = Math.min(Number(attendanceStats.payableDays || 0), workingDays);
  const ratio = payableDays / workingDays;
  const proratedGross = gross * ratio;

  const earnings = {
    basic: roundMoney(totals.earnings.basic * ratio),
    hra: roundMoney(totals.earnings.hra * ratio),
    conveyance: roundMoney(totals.earnings.conveyance * ratio),
    specialAllowance: roundMoney(totals.earnings.specialAllowance * ratio),
    otherEarnings: roundMoney(totals.earnings.otherEarnings * ratio)
  };

  const proratedMaster = salaryMaster ? {
    ...(salaryMaster.toObject?.() || salaryMaster),
    earnings,
    grossSalary: proratedGross,
    deductions: Object.fromEntries(Object.entries(masterDeductions(salaryMaster)).map(([k, v]) => [k, roundMoney(v * ratio)]))
  } : null;

  const employeeForCalc = { ...(employee.toObject?.() || employee), salary: { ...employee.salary, basic: earnings.basic, gross: proratedGross } };
  const extraEarnings = calculateCustomEarnings({ employee: employeeForCalc, rule, salaryMaster: proratedMaster });
  const deductions = calculateStatutoryDeductions({ employee: employeeForCalc, rule, salaryMaster: proratedMaster });
  const netPay = proratedGross + extraEarnings.total - deductions.total;
  return {
    gross: roundMoney(gross),
    proratedGross: roundMoney(proratedGross),
    basic: earnings.basic,
    hra: earnings.hra,
    conveyance: earnings.conveyance,
    specialAllowance: earnings.specialAllowance,
    otherEarnings: earnings.otherEarnings,
    customEarnings: extraEarnings.custom,
    deductions,
    netPay: roundMoney(netPay),
    salaryMasterId: salaryMaster?._id,
    salaryMasterEffectiveMonth: salaryMaster?.effectiveMonth
  };
}

module.exports = { calculateSalary, calculateStatutoryDeductions, roundMoney, asPercent, salaryTotals };
