import assert from 'node:assert/strict';
import { CAMPUS_SPACES } from '../src/data/floorplanData';
import { LIT_ROOMS } from '../src/services/energyModel';
import {
  AUDIT_HYPOTHESES,
  auditRecordsToCsv,
  computeEnergyAudit,
  type AuditVariableName,
} from '../src/services/energyAuditModel';

const REQUIRED_VARIABLES: AuditVariableName[] = [
  'electrical_input_w',
  'illuminance_lux',
  'thermal_loss_w',
  'ambient_temp_c',
  'relative_humidity_pct',
  'co2_ppm',
  'utilization_efficiency_pct',
];

function run() {
  const fixedTs = '2026-12-14T03:45:00.000Z';
  const baseline = computeEnergyAudit(CAMPUS_SPACES, {}, new Set(), fixedTs);

  // 1. Spatial alignment & 5+ variables requirement
  assert.equal(baseline.nodes.length, LIT_ROOMS.length, 'Expected all 105 lit FF-01 spaces');
  assert.equal(baseline.records.length, LIT_ROOMS.length * REQUIRED_VARIABLES.length, 'Expected 7 records per space');

  const varsPresent = new Set(baseline.records.map((r) => r.variable));
  assert.ok(varsPresent.size >= 5, 'Must track at least 5 variables');
  for (const v of REQUIRED_VARIABLES) {
    assert.ok(varsPresent.has(v), `Missing variable ${v}`);
  }

  // 2. Database record completeness (English fields, timestamp, method, unit, uncertainty, source_type)
  for (const rec of baseline.records) {
    assert.equal(rec.timestamp, fixedTs);
    assert.ok(rec.space_id.length > 0, 'space_id required');
    assert.ok(Number.isFinite(rec.value), `Non-finite value for ${rec.record_id}`);
    assert.ok(rec.unit.length > 0, `unit required for ${rec.record_id}`);
    assert.ok(rec.uncertainty.length > 0, `uncertainty required for ${rec.record_id}`);
    assert.ok(rec.method.length > 10, `method required for ${rec.record_id}`);
    assert.ok(['measured', 'estimated', 'cited'].includes(rec.source_type), `invalid source_type ${rec.source_type}`);
    assert.ok(!/[\u4e00-\u9fff]/.test(rec.method), `method must be in English: ${rec.method}`);
    assert.ok(!/[\u4e00-\u9fff]/.test(rec.space_name), `space_name in DB must be in English: ${rec.space_name}`);
  }

  // 3. Sankey energy conservation
  const sankeySum = baseline.sankeyLinks.reduce((s, l) => s + l.valueW, 0);
  assert.ok(
    Math.abs(sankeySum - baseline.totals.inputW) <= 50,
    `Sankey sum ${sankeySum} W must match total input ${baseline.totals.inputW} W`
  );

  // 4. Efficiency bounds, bottleneck, regression & carbon footprint
  assert.ok(baseline.totals.utilizationEfficiencyPct > 0 && baseline.totals.utilizationEfficiencyPct <= 100);
  assert.ok(baseline.totals.netSystemEfficiencyPct > 0 && baseline.totals.netSystemEfficiencyPct < 30);
  assert.ok(baseline.totals.dailyKwh > 0 && baseline.totals.dailyCo2Kg > 0 && baseline.totals.annualCo2Kg > 0);
  assert.equal(baseline.areaPowerRegression.n, LIT_ROOMS.length);
  assert.ok(baseline.areaPowerRegression.slope > 0, 'OLS area->power slope must be positive');
  assert.ok(baseline.areaPowerRegression.rSquared > 0.5, `Expected strong area->power R^2, got ${baseline.areaPowerRegression.rSquared}`);
  assert.ok(baseline.totals.bottleneckZone.length > 0);
  assert.ok(baseline.zoneData.length >= 4, 'Expected multiple campus zones');
  assert.equal(baseline.hourlySeries.length, 24, 'Expected 24-hour time series');

  // 5. Reactivity to switchboard changes
  const halfOff = computeEnergyAudit(CAMPUS_SPACES, { M105: 0, M106: 0, A114: 0 }, new Set(), fixedTs);
  assert.ok(halfOff.totals.inputW < baseline.totals.inputW, 'Turning off rooms must reduce inputW');

  // 6. Improvement hypotheses (H1-H4)
  assert.equal(AUDIT_HYPOTHESES.length, 4);
  const withH1 = computeEnergyAudit(CAMPUS_SPACES, {}, new Set(['h1_after_hours_shutoff']), fixedTs);
  assert.ok(
    withH1.totals.utilizationEfficiencyPct > baseline.totals.utilizationEfficiencyPct,
    'H1 must increase utilization efficiency'
  );
  assert.ok(
    withH1.totals.dailyKwh < baseline.totals.dailyKwh,
    'H1 post-17:40 shutoff must strictly reduce 24h integrated dailyKwh'
  );
  assert.ok(
    withH1.totals.annualCo2Kg < baseline.totals.annualCo2Kg,
    'H1 must reduce annual CO2 emissions'
  );

  const withH3 = computeEnergyAudit(CAMPUS_SPACES, {}, new Set(['h3_led_retrofit']), fixedTs);
  assert.ok(withH3.totals.inputW < baseline.totals.inputW, 'H3 LED retrofit must reduce electrical input');

  // 7. CSV export
  const csv = auditRecordsToCsv(baseline.records.slice(0, 10));
  const lines = csv.split('\n');
  assert.equal(lines.length, 11);
  assert.equal(
    lines[0],
    'record_id,timestamp,space_id,space_name,zone,variable,value,unit,uncertainty,method,source_type'
  );

  console.log(
    `test:energy-audit PASS (${baseline.nodes.length} spaces, ${baseline.records.length} records, ` +
      `input ${(baseline.totals.inputW / 1000).toFixed(2)} kW, eff ${baseline.totals.utilizationEfficiencyPct}%)`
  );
}

run();
