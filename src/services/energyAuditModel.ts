/**
 * Cycle 2 Campus Energy Audit Model
 *
 * Driving Question: "Is our campus using energy efficiently?"
 *
 * Tracks a 7-variable causal energy cycle across all 105 lit FF-01 campus spaces:
 *   1. electrical_input_w       — Lighting electrical power input (W)
 *   2. illuminance_lux          — Delivered indoor illuminance (lx)
 *   3. thermal_loss_w           — Sensible waste heat dissipation into room air (W)
 *   4. ambient_temp_c           — Indoor air temperature (°C, thermal comfort state)
 *   5. relative_humidity_pct    — Indoor relative humidity (%, comfort state)
 *   6. co2_ppm                  — Indoor CO2 concentration (ppm, occupancy & ventilation proxy)
 *   7. utilization_efficiency_pct — End-use occupied lighting efficiency (%)
 *
 * Every database record carries English field names, timestamp, measurement/estimation
 * method, raw value, unit, uncertainty, and source_type ('measured' | 'estimated' | 'cited').
 */
import type { CampusSpace } from '../types/campus';
import { FULL_LOAD_W, LIGHTING, LIT_ROOMS, lampsOnIn, type LampState } from './energyModel';

export type AuditSourceType = 'measured' | 'estimated' | 'cited';

export type AuditVariableName =
  | 'electrical_input_w'
  | 'illuminance_lux'
  | 'thermal_loss_w'
  | 'ambient_temp_c'
  | 'relative_humidity_pct'
  | 'co2_ppm'
  | 'utilization_efficiency_pct';

export interface AuditDatabaseRecord {
  record_id: string;
  timestamp: string;
  space_id: string;
  space_name: string;
  zone: string;
  variable: AuditVariableName;
  value: number;
  unit: string;
  uncertainty: string;
  method: string;
  source_type: AuditSourceType;
}

export interface RoomAuditNode {
  spaceId: string;
  spaceName: string;
  englishName: string;
  zone: string;
  category: CampusSpace['category'];
  areaM2: number;
  basis: 'surveyed' | 'counted' | 'estimated';
  lampsOn: number;
  lampsTotal: number;
  electricalInputW: number;
  electricalSource: AuditSourceType;
  electricalUncertainty: string;
  luminousUsefulW: number;
  thermalLossW: number;
  illuminanceLux: number;
  illuminanceUncertainty: string;
  ambientTempC: number;
  relativeHumidityPct: number;
  co2Ppm: number;
  envSource: AuditSourceType;
  envUncertainty: { temp: string; humidity: string; co2: string };
  occupancyFactor: number;
  usefulOccupiedW: number;
  unoccupiedWasteW: number;
  utilizationEfficiencyPct: number;
}

export interface SankeyLink {
  source: string;
  target: string;
  valueW: number;
  sharePct: number;
  color: string;
  label: string;
}

export interface ZoneEfficiencyDatum {
  zone: string;
  rooms: number;
  inputW: number;
  usefulW: number;
  wasteW: number;
  efficiencyPct: number;
  avgCo2Ppm: number;
  avgTempC: number;
}

export interface HourlyAuditPoint {
  hour: number;
  label: string;
  occupancyPct: number;
  baselineInputKw: number;
  simulatedInputKw: number;
  usefulKw: number;
  wasteKw: number;
  avgCo2Ppm: number;
}

export type HypothesisId =
  | 'h1_after_hours_shutoff'
  | 'h2_daylight_dimming'
  | 'h3_led_retrofit'
  | 'h4_co2_occupancy_link';

export interface HypothesisSpec {
  id: HypothesisId;
  code: string;
  title: string;
  mechanism: string;
  targetVariables: AuditVariableName[];
  expectedSavingPct: number;
}

export const AUDIT_HYPOTHESES: readonly HypothesisSpec[] = [
  {
    id: 'h1_after_hours_shutoff',
    code: 'H1',
    title: 'Post-17:40 Unoccupied Room Shutoff',
    mechanism: 'Automate or schedule circuit shutoff for empty classrooms and offices after 17:40, eliminating standby lighting waste.',
    targetVariables: ['electrical_input_w', 'thermal_loss_w', 'utilization_efficiency_pct'],
    expectedSavingPct: 28,
  },
  {
    id: 'h2_daylight_dimming',
    code: 'H2',
    title: 'Daylight-Linked 50% Perimeter Dimming',
    mechanism: 'Dim perimeter classroom and studio LED panels by 45% between 10:00 and 15:00 when natural daylight exceeds 300 lx.',
    targetVariables: ['electrical_input_w', 'illuminance_lux', 'thermal_loss_w'],
    expectedSavingPct: 16,
  },
  {
    id: 'h3_led_retrofit',
    code: 'H3',
    title: 'High-Efficacy LED Upgrade (100 → 130 lm/W)',
    mechanism: 'Replace 40 W panels with 31 W high-efficacy 130 lm/W drivers to deliver identical desktop illuminance with 23% lower electrical input.',
    targetVariables: ['electrical_input_w', 'thermal_loss_w', 'utilization_efficiency_pct'],
    expectedSavingPct: 23,
  },
  {
    id: 'h4_co2_occupancy_link',
    code: 'H4',
    title: 'CO₂-Coupled Occupancy & Ventilation Control',
    mechanism: 'Use indoor CO₂ rise (>650 ppm) as a live occupancy/ventilation signal to scale lighting and fresh-air exchange only when occupied.',
    targetVariables: ['co2_ppm', 'utilization_efficiency_pct', 'ambient_temp_c'],
    expectedSavingPct: 14,
  },
] as const;

export const AUDIT_CONSTANTS = {
  ledEfficacyLmPerW: 100, // Standard 600x600 LED panel
  upgradedEfficacyLmPerW: 130,
  visibleRadiantFraction: 0.25, // 25% visible light, 75% sensible heat dissipation
  utilizationFactor: 0.62,
  maintenanceFactor: 0.85,
  gridCo2KgPerKwh: 0.581, // North China Grid emission factor (kg CO2 / kWh, MEE cited)
  schoolDaysPerYear: 180,
  // Baseline school-day occupancy schedule factor (fraction of active/occupied time across operating window 08:00-21:00)
  defaultOccupancyByCategory: {
    classroom: 0.58,
    laboratory: 0.45,
    creative_maker: 0.52,
    library_reading: 0.72,
    quiet_study: 0.68,
    office: 0.64,
    performance_hall: 0.35,
    dining: 0.42,
    health_service: 0.55,
  } as Record<string, number>,
} as const;

function zoneOfSpace(space: CampusSpace): string {
  if (space.id.startsWith('M')) return 'M-Wing Classrooms & Labs';
  if (space.id.startsWith('A') && space.category === 'classroom') return 'A-Wing Classrooms';
  if (space.category === 'library_reading' || space.category === 'quiet_study') return 'Library & Study';
  if (space.category === 'dining' || space.category === 'performance_hall') return 'Dining & Arena';
  if (space.category === 'office' || space.category === 'health_service') return 'Offices & Support';
  return 'Studios & Labs';
}

const LIT_BASIS_MAP = new Map(LIT_ROOMS.map((r) => [r.id, r]));

export interface LinearRegressionResult {
  n: number;
  slope: number;
  intercept: number;
  rSquared: number;
}

export interface AuditSnapshot {
  timestamp: string;
  nodes: RoomAuditNode[];
  nodeById: Map<string, RoomAuditNode>;
  records: AuditDatabaseRecord[];
  totals: {
    rooms: number;
    fullLoadW: number;
    inputW: number;
    luminousW: number;
    thermalLossW: number;
    usefulOccupiedW: number;
    unoccupiedWasteW: number;
    luminousEfficacyPct: number;
    utilizationEfficiencyPct: number;
    netSystemEfficiencyPct: number;
    dailyKwh: number;
    dailyUsefulKwh: number;
    dailyCostYuan: number;
    dailyWasteKwh: number;
    dailyWasteCostYuan: number;
    dailyCo2Kg: number;
    annualKwh: number;
    annualCostYuan: number;
    annualCo2Kg: number;
    bottleneckZone: string;
    bottleneckEfficiencyPct: number;
  };
  areaPowerRegression: LinearRegressionResult;
  sankeyLinks: SankeyLink[];
  zoneData: ZoneEfficiencyDatum[];
  hourlySeries: HourlyAuditPoint[];
}

function computeOlsRegression(points: Array<{ x: number; y: number }>): LinearRegressionResult {
  const n = points.length;
  if (n < 2) return { n, slope: 0, intercept: 0, rSquared: 0 };
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  let ssXX = 0;
  let ssYY = 0;
  let ssXY = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    ssXX += dx * dx;
    ssYY += dy * dy;
    ssXY += dx * dy;
  }
  const slope = ssXX > 0 ? ssXY / ssXX : 0;
  const intercept = meanY - slope * meanX;
  const rSquared = ssXX > 0 && ssYY > 0 ? (ssXY * ssXY) / (ssXX * ssYY) : 0;
  return {
    n,
    slope: Number(slope.toFixed(2)),
    intercept: Number(intercept.toFixed(1)),
    rSquared: Number(rSquared.toFixed(3)),
  };
}

/**
 * Computes the complete reactive Energy Audit Snapshot from current campus spaces,
 * switchboard lamp state, and active improvement hypotheses.
 */
export function computeEnergyAudit(
  spaces: CampusSpace[],
  lampState: LampState,
  activeHypotheses: ReadonlySet<HypothesisId> = new Set(),
  nowIso: string = new Date().toISOString()
): AuditSnapshot {
  const hasH1 = activeHypotheses.has('h1_after_hours_shutoff');
  const hasH2 = activeHypotheses.has('h2_daylight_dimming');
  const hasH3 = activeHypotheses.has('h3_led_retrofit');
  const hasH4 = activeHypotheses.has('h4_co2_occupancy_link');

  const efficacyScale = hasH3 ? AUDIT_CONSTANTS.ledEfficacyLmPerW / AUDIT_CONSTANTS.upgradedEfficacyLmPerW : 1;
  const daylightScale = hasH2 ? 0.84 : 1; // 16% average reduction across operating day
  const powerScale = efficacyScale * daylightScale;

  const nodes: RoomAuditNode[] = [];
  const records: AuditDatabaseRecord[] = [];
  const ts = nowIso;

  for (const space of spaces) {
    const lit = LIT_BASIS_MAP.get(space.id);
    if (!lit) continue;

    const lampsOn = lampsOnIn(lampState, lit);
    const areaM2 = space.areaM2 ?? 68;
    const rawElectricalW = lampsOn * LIGHTING.lampWatts;
    const electricalInputW = Number((rawElectricalW * powerScale).toFixed(1));

    const luminousUsefulW = Number((electricalInputW * AUDIT_CONSTANTS.visibleRadiantFraction).toFixed(1));
    const thermalLossW = Number((electricalInputW - luminousUsefulW).toFixed(1));

    const totalLumens = rawElectricalW * daylightScale * AUDIT_CONSTANTS.ledEfficacyLmPerW;
    const illuminanceLux = areaM2 > 0
      ? Number(((totalLumens * AUDIT_CONSTANTS.utilizationFactor * AUDIT_CONSTANTS.maintenanceFactor) / areaM2).toFixed(0))
      : 0;

    const baseOcc = AUDIT_CONSTANTS.defaultOccupancyByCategory[space.category] ?? 0.55;
    // H1 removes after-hours unoccupied standby; H4 tightens occupancy-to-lighting coupling
    const effectiveOcc = Math.min(0.96, baseOcc + (hasH1 ? 0.24 : 0) + (hasH4 ? 0.12 : 0));

    const usefulOccupiedW = Number((electricalInputW * effectiveOcc).toFixed(1));
    const unoccupiedWasteW = Number((electricalInputW - usefulOccupiedW).toFixed(1));
    const utilizationEfficiencyPct = electricalInputW > 0
      ? Number(((usefulOccupiedW / electricalInputW) * 100).toFixed(1))
      : 0;

    const env = space.environment;
    const isLiveSensor = env?.source === 'sensor' && env?.sensorHealth === 'live';
    const envSource: AuditSourceType = isLiveSensor ? 'measured' : 'cited';
    const ambientTempC = Number((env?.temperature ?? 22.4).toFixed(1));
    const relativeHumidityPct = Number((env?.humidity ?? 46).toFixed(0));
    const co2Base = env?.co2 ?? 540;
    const co2Ppm = Number((hasH4 && co2Base > 650 ? co2Base * 0.86 : co2Base).toFixed(0));

    const electricalSource: AuditSourceType = lit.basis === 'surveyed' ? 'measured' : 'estimated';
    const electricalUncertainty = lit.basis === 'surveyed' ? '±5%' : lit.basis === 'counted' ? '±10%' : '±20%';
    const illuminanceUncertainty = lit.basis === 'surveyed' ? '±12%' : '±25%';
    const envUncertainty = isLiveSensor
      ? { temp: '±0.3 °C', humidity: '±2 %', co2: '±40 ppm' }
      : { temp: '±0.8 °C', humidity: '±5 %', co2: '±75 ppm' };

    const zone = zoneOfSpace(space);
    const spaceName = space.name || space.id;
    const englishName = space.englishName || space.id;

    const node: RoomAuditNode = {
      spaceId: space.id,
      spaceName,
      englishName,
      zone,
      category: space.category,
      areaM2,
      basis: lit.basis,
      lampsOn,
      lampsTotal: lit.lamps,
      electricalInputW,
      electricalSource,
      electricalUncertainty,
      luminousUsefulW,
      thermalLossW,
      illuminanceLux,
      illuminanceUncertainty,
      ambientTempC,
      relativeHumidityPct,
      co2Ppm,
      envSource,
      envUncertainty,
      occupancyFactor: effectiveOcc,
      usefulOccupiedW,
      unoccupiedWasteW,
      utilizationEfficiencyPct,
    };
    nodes.push(node);

    const pushRec = (
      variable: AuditVariableName,
      value: number,
      unit: string,
      uncertainty: string,
      method: string,
      source_type: AuditSourceType
    ) => {
      records.push({
        record_id: `${space.id}-${variable}`,
        timestamp: ts,
        space_id: space.id,
        space_name: englishName,
        zone,
        variable,
        value,
        unit,
        uncertainty,
        method,
        source_type,
      });
    };

    pushRec(
      'electrical_input_w',
      electricalInputW,
      'W',
      electricalUncertainty,
      lit.basis === 'surveyed'
        ? 'Rated 40W LED panel count (12 panels/classroom) x active switchboard state'
        : 'Area-scaled lamp density (1 lamp / 5.7 m2) x 40W rated power',
      electricalSource
    );
    pushRec(
      'illuminance_lux',
      illuminanceLux,
      'lx',
      illuminanceUncertainty,
      'Lumen method: (P * 100 lm/W * UF 0.62 * MF 0.85) / floor_area_m2',
      'estimated'
    );
    pushRec(
      'thermal_loss_w',
      thermalLossW,
      'W',
      '±10%',
      'Sensible heat fraction (75% of LED electrical input dissipated as heat)',
      'estimated'
    );
    pushRec(
      'ambient_temp_c',
      ambientTempC,
      'degC',
      envUncertainty.temp,
      isLiveSensor ? 'Live SHT4x/SCD4x sensor reading via campus API' : 'Cycle 1 Living Atlas spatial baseline',
      envSource
    );
    pushRec(
      'relative_humidity_pct',
      relativeHumidityPct,
      '%',
      envUncertainty.humidity,
      isLiveSensor ? 'Live SHT4x/SCD4x sensor reading via campus API' : 'Cycle 1 Living Atlas spatial baseline',
      envSource
    );
    pushRec(
      'co2_ppm',
      co2Ppm,
      'ppm',
      envUncertainty.co2,
      isLiveSensor ? 'Live SCD4x NDIR CO2 sensor reading via campus API' : 'Cycle 1 Living Atlas spatial baseline',
      envSource
    );
    pushRec(
      'utilization_efficiency_pct',
      utilizationEfficiencyPct,
      '%',
      '±12%',
      'Occupied useful lighting ratio: (P_occupied_useful / P_electrical_input) * 100',
      'estimated'
    );
  }

  const inputW = nodes.reduce((s, n) => s + n.electricalInputW, 0);
  const luminousW = nodes.reduce((s, n) => s + n.luminousUsefulW, 0);
  const thermalLossW = nodes.reduce((s, n) => s + n.thermalLossW, 0);
  const usefulOccupiedW = nodes.reduce((s, n) => s + n.usefulOccupiedW, 0);
  const unoccupiedWasteW = nodes.reduce((s, n) => s + n.unoccupiedWasteW, 0);

  const luminousEfficacyPct = inputW > 0 ? Number(((luminousW / inputW) * 100).toFixed(1)) : 0;
  const utilizationEfficiencyPct = inputW > 0 ? Number(((usefulOccupiedW / inputW) * 100).toFixed(1)) : 0;
  // Net chain efficiency: electrical -> useful occupied luminous delivery
  const netSystemEfficiencyPct = inputW > 0
    ? Number((((usefulOccupiedW * AUDIT_CONSTANTS.visibleRadiantFraction) / inputW) * 100).toFixed(1))
    : 0;

  // OLS Linear Regression: Floor Area (m2) -> Electrical Input Power (W)
  const areaPowerRegression = computeOlsRegression(
    nodes.map((n) => ({ x: n.areaM2, y: n.electricalInputW }))
  );

  // Zone aggregation
  const zoneMap = new Map<string, RoomAuditNode[]>();
  for (const n of nodes) {
    const arr = zoneMap.get(n.zone) ?? [];
    arr.push(n);
    zoneMap.set(n.zone, arr);
  }
  const zoneData: ZoneEfficiencyDatum[] = Array.from(zoneMap.entries())
    .map(([zone, arr]) => {
      const zInput = arr.reduce((s, x) => s + x.electricalInputW, 0);
      const zUseful = arr.reduce((s, x) => s + x.usefulOccupiedW, 0);
      const zWaste = arr.reduce((s, x) => s + x.unoccupiedWasteW, 0);
      return {
        zone,
        rooms: arr.length,
        inputW: Number(zInput.toFixed(0)),
        usefulW: Number(zUseful.toFixed(0)),
        wasteW: Number(zWaste.toFixed(0)),
        efficiencyPct: zInput > 0 ? Number(((zUseful / zInput) * 100).toFixed(1)) : 0,
        avgCo2Ppm: Number((arr.reduce((s, x) => s + x.co2Ppm, 0) / arr.length).toFixed(0)),
        avgTempC: Number((arr.reduce((s, x) => s + x.ambientTempC, 0) / arr.length).toFixed(1)),
      };
    })
    .sort((a, b) => b.inputW - a.inputW);

  const activeZones = zoneData.filter((z) => z.inputW > 0);
  const bottleneck = activeZones.reduce(
    (min, z) => (z.efficiencyPct < min.efficiencyPct ? z : min),
    activeZones[0] ?? { zone: 'None', efficiencyPct: 0 }
  );

  // Sankey conservation: Electrical Input -> Useful Occupied Light / Unoccupied Standby Waste / Thermal Dissipation
  const usefulLightW = Number((usefulOccupiedW * AUDIT_CONSTANTS.visibleRadiantFraction).toFixed(1));
  const wasteLightW = Number((unoccupiedWasteW * AUDIT_CONSTANTS.visibleRadiantFraction).toFixed(1));
  const usefulHeatW = Number((usefulOccupiedW * (1 - AUDIT_CONSTANTS.visibleRadiantFraction)).toFixed(1));
  const wasteHeatW = Number((unoccupiedWasteW * (1 - AUDIT_CONSTANTS.visibleRadiantFraction)).toFixed(1));
  const pct = (w: number) => (inputW > 0 ? Number(((w / inputW) * 100).toFixed(1)) : 0);

  const sankeyLinks: SankeyLink[] = [
    {
      source: 'Grid Electrical Input',
      target: 'Useful Luminous Output (Occupied)',
      valueW: usefulLightW,
      sharePct: pct(usefulLightW),
      color: '#2d9d78',
      label: 'Useful Light',
    },
    {
      source: 'Grid Electrical Input',
      target: 'Unoccupied Luminous Waste',
      valueW: wasteLightW,
      sharePct: pct(wasteLightW),
      color: '#f5b623',
      label: 'Empty-Room Light',
    },
    {
      source: 'Grid Electrical Input',
      target: 'Thermal Heat Gain (Occupied)',
      valueW: usefulHeatW,
      sharePct: pct(usefulHeatW),
      color: '#e67e22',
      label: 'Occupied Heat',
    },
    {
      source: 'Grid Electrical Input',
      target: 'Thermal Waste (Unoccupied)',
      valueW: wasteHeatW,
      sharePct: pct(wasteHeatW),
      color: '#d94848',
      label: 'Unoccupied Heat',
    },
  ];

  // 24-hour time-series profile (incorporating post-17:40 empty-room lighting surge)
  const hourlyOccupancy = [
    0.02, 0.02, 0.02, 0.02, 0.02, 0.02, 0.05, 0.25,
    0.78, 0.92, 0.95, 0.88, 0.55, 0.84, 0.91, 0.86,
    0.68, 0.42, 0.22, 0.14, 0.08, 0.04, 0.02, 0.02,
  ];
  const hourlyBaselineLightingFraction = [
    0.04, 0.04, 0.04, 0.04, 0.04, 0.04, 0.10, 0.45,
    0.92, 0.96, 0.96, 0.95, 0.88, 0.94, 0.96, 0.95,
    0.88, 0.78, 0.62, 0.46, 0.28, 0.10, 0.05, 0.04,
  ];

  const baseKw = FULL_LOAD_W / 1000;
  const currentSwitchShare = FULL_LOAD_W > 0 ? nodes.reduce((s, n) => s + n.lampsOn * LIGHTING.lampWatts, 0) / FULL_LOAD_W : 1;

  const hourlySeries: HourlyAuditPoint[] = hourlyOccupancy.map((occ, hour) => {
    const baselineInputKw = Number((baseKw * hourlyBaselineLightingFraction[hour]).toFixed(2));
    let simFrac = hourlyBaselineLightingFraction[hour] * currentSwitchShare;
    if (hasH1 && hour >= 18) simFrac = Math.min(simFrac, occ * 1.1);
    if (hasH2 && hour >= 10 && hour <= 15) simFrac *= 0.65;
    if (hasH3) simFrac *= efficacyScale;
    if (hasH4) simFrac *= Math.max(0.7, Math.min(1, occ + 0.15));

    const simulatedInputKw = Number((baseKw * simFrac).toFixed(2));
    const usefulKw = Number(Math.min(simulatedInputKw, baseKw * occ * (hasH3 ? efficacyScale : 1)).toFixed(2));
    const wasteKw = Number(Math.max(0, simulatedInputKw - usefulKw).toFixed(2));
    const avgCo2Ppm = Math.round(420 + occ * 440 * (hasH4 ? 0.86 : 1));

    return {
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      occupancyPct: Math.round(occ * 100),
      baselineInputKw,
      simulatedInputKw,
      usefulKw,
      wasteKw,
      avgCo2Ppm,
    };
  });

  // Integrate 24-hour curve directly so all hypotheses (including H1 post-17:40 shutoff) reflect accurately in daily/annual totals.
  const dailyKwh = Number(hourlySeries.reduce((s, p) => s + p.simulatedInputKw, 0).toFixed(1));
  const dailyUsefulKwh = Number(hourlySeries.reduce((s, p) => s + p.usefulKw, 0).toFixed(1));
  const dailyWasteKwh = Number(hourlySeries.reduce((s, p) => s + p.wasteKw, 0).toFixed(1));
  const dailyCostYuan = Number((dailyKwh * LIGHTING.pricePerKwh).toFixed(2));
  const dailyWasteCostYuan = Number((dailyWasteKwh * LIGHTING.pricePerKwh).toFixed(2));
  const dailyCo2Kg = Number((dailyKwh * AUDIT_CONSTANTS.gridCo2KgPerKwh).toFixed(1));
  const annualKwh = Number((dailyKwh * AUDIT_CONSTANTS.schoolDaysPerYear).toFixed(0));
  const annualCostYuan = Number((dailyCostYuan * AUDIT_CONSTANTS.schoolDaysPerYear).toFixed(0));
  const annualCo2Kg = Number((dailyCo2Kg * AUDIT_CONSTANTS.schoolDaysPerYear).toFixed(0));

  return {
    timestamp: ts,
    nodes,
    nodeById: new Map(nodes.map((n) => [n.spaceId, n])),
    records,
    totals: {
      rooms: nodes.length,
      fullLoadW: FULL_LOAD_W,
      inputW: Number(inputW.toFixed(0)),
      luminousW: Number(luminousW.toFixed(0)),
      thermalLossW: Number(thermalLossW.toFixed(0)),
      usefulOccupiedW: Number(usefulOccupiedW.toFixed(0)),
      unoccupiedWasteW: Number(unoccupiedWasteW.toFixed(0)),
      luminousEfficacyPct,
      utilizationEfficiencyPct,
      netSystemEfficiencyPct,
      dailyKwh,
      dailyUsefulKwh,
      dailyCostYuan,
      dailyWasteKwh,
      dailyWasteCostYuan,
      dailyCo2Kg,
      annualKwh,
      annualCostYuan,
      annualCo2Kg,
      bottleneckZone: bottleneck.zone,
      bottleneckEfficiencyPct: bottleneck.efficiencyPct,
    },
    areaPowerRegression,
    sankeyLinks,
    zoneData,
    hourlySeries,
  };
}

/** Serialize the English-language Campus Energy Audit Database to RFC 4180 CSV. */
export function auditRecordsToCsv(records: AuditDatabaseRecord[]): string {
  const headers = [
    'record_id',
    'timestamp',
    'space_id',
    'space_name',
    'zone',
    'variable',
    'value',
    'unit',
    'uncertainty',
    'method',
    'source_type',
  ];
  const escape = (v: string | number) => {
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  for (const r of records) {
    lines.push([
      r.record_id,
      r.timestamp,
      r.space_id,
      r.space_name,
      r.zone,
      r.variable,
      r.value,
      r.unit,
      r.uncertainty,
      r.method,
      r.source_type,
    ].map(escape).join(','));
  }
  return lines.join('\n');
}
