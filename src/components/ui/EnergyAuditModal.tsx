import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Database,
  Download,
  FileSpreadsheet,
  FlaskConical,
  GitBranch,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { CampusSpace } from '../../types/campus';
import type { Lighting } from '../../services/energyModel';
import {
  AUDIT_HYPOTHESES,
  auditRecordsToCsv,
  computeEnergyAudit,
  type AuditSourceType,
  type AuditVariableName,
  type HypothesisId,
} from '../../services/energyAuditModel';

type AuditTab = 'dashboard' | 'database' | 'report';

interface EnergyAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  spaces: CampusSpace[];
  lighting: Lighting;
  onSelectSpace: (id: string) => void;
}

const SOURCE_BADGE: Record<AuditSourceType, string> = {
  measured: 'bg-[#e3f6ef] text-[#176b4f]',
  estimated: 'bg-[#fff3d6] text-[#8a5d00]',
  cited: 'bg-ink/[0.07] text-crater',
};

const VARIABLE_OPTIONS: Array<{ value: 'all' | AuditVariableName; label: string }> = [
  { value: 'all', label: 'All 7 Variables' },
  { value: 'electrical_input_w', label: 'electrical_input_w (W)' },
  { value: 'illuminance_lux', label: 'illuminance_lux (lx)' },
  { value: 'thermal_loss_w', label: 'thermal_loss_w (W)' },
  { value: 'ambient_temp_c', label: 'ambient_temp_c (degC)' },
  { value: 'relative_humidity_pct', label: 'relative_humidity_pct (%)' },
  { value: 'co2_ppm', label: 'co2_ppm (ppm)' },
  { value: 'utilization_efficiency_pct', label: 'utilization_efficiency_pct (%)' },
];

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const EnergyAuditModal: React.FC<EnergyAuditModalProps> = ({
  isOpen,
  onClose,
  spaces,
  lighting,
  onSelectSpace,
}) => {
  const [tab, setTab] = useState<AuditTab>('dashboard');
  const [activeHypotheses, setActiveHypotheses] = useState<Set<HypothesisId>>(() => new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [varFilter, setVarFilter] = useState<'all' | AuditVariableName>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | AuditSourceType>('all');

  const audit = useMemo(
    () => computeEnergyAudit(spaces, lighting.state, activeHypotheses),
    [spaces, lighting.state, activeHypotheses]
  );

  const baselineAudit = useMemo(
    () => (activeHypotheses.size === 0 ? audit : computeEnergyAudit(spaces, lighting.state, new Set())),
    [spaces, lighting.state, activeHypotheses, audit]
  );

  // Exact single-hypothesis daily kWh savings computed directly from the 24h model (not hardcoded)
  const hypothesisImpacts = useMemo(() => {
    const map = new Map<HypothesisId, { savedKwh: number; savedPct: number }>();
    const baseDaily = baselineAudit.totals.dailyKwh;
    for (const h of AUDIT_HYPOTHESES) {
      const sim = computeEnergyAudit(spaces, lighting.state, new Set([h.id]));
      const savedKwh = Math.max(0, Number((baseDaily - sim.totals.dailyKwh).toFixed(1)));
      const savedPct = baseDaily > 0 ? Number(((savedKwh / baseDaily) * 100).toFixed(1)) : 0;
      map.set(h.id, { savedKwh, savedPct });
    }
    return map;
  }, [spaces, lighting.state, baselineAudit.totals.dailyKwh]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return audit.records.filter((r) => {
      if (varFilter !== 'all' && r.variable !== varFilter) return false;
      if (sourceFilter !== 'all' && r.source_type !== sourceFilter) return false;
      if (q && !r.space_id.toLowerCase().includes(q) && !r.space_name.toLowerCase().includes(q) && !r.zone.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [audit.records, searchQuery, varFilter, sourceFilter]);

  useEffect(() => {
    if (!isOpen) return;
    setTab('dashboard');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const toggleHypothesis = (id: HypothesisId) => {
    setActiveHypotheses((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const savedDailyKwh = Math.max(0, Number((baselineAudit.totals.dailyKwh - audit.totals.dailyKwh).toFixed(1)));
  const savedAnnualCo2Kg = Math.max(0, Math.round(baselineAudit.totals.annualCo2Kg - audit.totals.annualCo2Kg));

  // Sankey layout geometry
  const sankeyTotal = Math.max(1, audit.totals.inputW);
  const sankeyH = 220;
  const sankeyUsableH = 152;
  let leftCursorY = 24;
  let rightCursorY = 24;
  const sankeyPaths = audit.sankeyLinks.map((link) => {
    const h = audit.totals.inputW > 0 ? Math.max(8, (link.valueW / sankeyTotal) * sankeyUsableH) : 10;
    const sourceY = leftCursorY;
    const y1 = rightCursorY;
    leftCursorY += h;
    rightCursorY += h + 10;
    return { ...link, sourceY, y1, h };
  });
  const sankeyLeftH = Math.max(16, leftCursorY - 24);

  // Bar chart geometry
  const maxZoneW = Math.max(1, ...audit.zoneData.map((z) => z.inputW));

  // Time-series SVG geometry
  const tsW = 560;
  const tsH = 190;
  const padL = 38;
  const padR = 14;
  const padT = 16;
  const padB = 26;
  const plotW = tsW - padL - padR;
  const plotH = tsH - padT - padB;
  const maxSeriesKw = Math.max(10, ...audit.hourlySeries.map((p) => Math.max(p.baselineInputKw, p.simulatedInputKw)));
  const xOf = (i: number) => padL + (i / 23) * plotW;
  const yOf = (kw: number) => padT + plotH - (kw / maxSeriesKw) * plotH;
  const linePath = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
  const areaPath = (vals: number[]) =>
    `${linePath(vals)} L${xOf(vals.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} L${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Campus Energy Audit"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-3 backdrop-blur-sm md:p-6"
    >
      <div className="flex h-full max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-[22px] border hairline bg-[#f8f9fb] text-ink shadow-2xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b hairline bg-white px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#fff3d6] px-2.5 py-0.5 text-[11px] font-semibold text-[#8a5d00]">
                Cycle 2 · Campus Energy Audit
              </span>
              <span className="text-[11.5px] text-crater">
                7 Variables · {audit.totals.rooms} FF-01 Spaces · {audit.records.length} Records
              </span>
            </div>
            <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.01em] text-ink">
              Driving Question: Is our campus using energy efficiently?
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <nav className="flex rounded-full bg-ink/[0.05] p-1 text-[12.5px] font-medium" aria-label="Audit sections">
              <button
                type="button"
                onClick={() => setTab('dashboard')}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors ${
                  tab === 'dashboard' ? 'bg-white text-ink shadow-sm' : 'text-crater hover:text-ink'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Audit Map & Charts
              </button>
              <button
                type="button"
                onClick={() => setTab('database')}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors ${
                  tab === 'database' ? 'bg-white text-ink shadow-sm' : 'text-crater hover:text-ink'
                }`}
              >
                <Database className="h-3.5 w-3.5" />
                Audit Database
              </button>
              <button
                type="button"
                onClick={() => setTab('report')}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors ${
                  tab === 'report' ? 'bg-white text-ink shadow-sm' : 'text-crater hover:text-ink'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                Model Report
              </button>
            </nav>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Energy Audit"
              className="rounded-full p-2 text-crater hover:bg-ink/[0.06] hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto p-5">
          {tab === 'dashboard' && (
            <div className="space-y-5">
              {/* Top KPI strip */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-[16px] border hairline bg-white p-4">
                  <div className="text-[11.5px] text-crater">24h Integrated Load &amp; Carbon</div>
                  <div className="mt-1 text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums">
                    {audit.totals.dailyKwh} <span className="text-[13px] font-medium text-crater">kWh/day</span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-dust">
                    ¥{audit.totals.dailyCostYuan}/day · {audit.totals.dailyCo2Kg} kg CO₂/day ({(audit.totals.annualCo2Kg / 1000).toFixed(1)} t/yr)
                    {savedDailyKwh > 0 && (
                      <span className="ml-1 font-medium text-calm">(-{savedDailyKwh} kWh/day, -{savedAnnualCo2Kg} kg CO₂/yr)</span>
                    )}
                  </div>
                </div>

                <div className="rounded-[16px] border hairline bg-white p-4">
                  <div className="text-[11.5px] text-crater">Occupied Utilization Efficiency</div>
                  <div className="mt-1 text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-calm">
                    {audit.totals.utilizationEfficiencyPct}%
                  </div>
                  <div className="mt-1.5 text-[11px] text-dust">
                    Useful: {(audit.totals.usefulOccupiedW / 1000).toFixed(2)} kW · Net luminous: {audit.totals.netSystemEfficiencyPct}%
                  </div>
                </div>

                <div className="rounded-[16px] border hairline bg-white p-4">
                  <div className="text-[11.5px] text-crater">Unoccupied & Thermal Loss</div>
                  <div className="mt-1 text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#c9532b]">
                    {(audit.totals.unoccupiedWasteW / 1000).toFixed(2)} <span className="text-[13px] font-medium text-crater">kW</span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-dust">
                    Waste: {audit.totals.dailyWasteKwh} kWh/day (¥{audit.totals.dailyWasteCostYuan}) · Heat: {(audit.totals.thermalLossW / 1000).toFixed(2)} kW
                  </div>
                </div>

                <div className="rounded-[16px] border hairline bg-white p-4">
                  <div className="text-[11.5px] text-crater">Primary Efficiency Bottleneck</div>
                  <div className="mt-1 truncate text-[16px] font-semibold leading-snug text-ink">
                    {audit.totals.bottleneckZone}
                  </div>
                  <div className="mt-1.5 text-[11px] text-dust">
                    Lowest zone utilization: {audit.totals.bottleneckEfficiencyPct}%
                  </div>
                </div>
              </div>

              {/* Interactive Hypothesis Simulator */}
              <section className="rounded-[16px] border hairline bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-[#c98a00]" />
                    <h3 className="text-[13.5px] font-semibold text-ink">
                      Testable Improvement Hypotheses (What-If Model)
                    </h3>
                  </div>
                  {activeHypotheses.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveHypotheses(new Set())}
                      className="rounded-full bg-ink/[0.06] px-2.5 py-1 text-[11px] font-medium text-crater hover:text-ink"
                    >
                      Reset to Baseline
                    </button>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {AUDIT_HYPOTHESES.map((h) => {
                    const active = activeHypotheses.has(h.id);
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => toggleHypothesis(h.id)}
                        className={`rounded-[12px] border p-3 text-left transition-all ${
                          active
                            ? 'border-[#f5b623] bg-[#fff9eb]'
                            : 'hairline bg-[#fafbfc] hover:border-ink/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold text-ink">
                            <span className="mr-1.5 rounded bg-ink px-1.5 py-0.5 text-[10.5px] text-white">{h.code}</span>
                            {h.title}
                          </span>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold tabular-nums ${active ? 'bg-[#f5b623] text-ink' : 'bg-ink/[0.07] text-crater'}`}>
                            -{hypothesisImpacts.get(h.id)?.savedKwh ?? 0} kWh/d ({hypothesisImpacts.get(h.id)?.savedPct ?? h.expectedSavingPct}%)
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11.5px] leading-relaxed text-crater">{h.mechanism}</p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 3 Statistical Charts */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {/* Chart 1: Energy Flow Sankey Diagram */}
                <section className="rounded-[16px] border hairline bg-white p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
                      <GitBranch className="h-4 w-4 text-calm" />
                      1. Energy Flow Sankey Diagram (Input → Output & Loss)
                    </h3>
                    <span className="text-[11px] text-dust">Conservation: 100%</span>
                  </div>
                  <svg viewBox={`0 0 520 ${sankeyH}`} className="mt-3 w-full overflow-visible" role="img" aria-label="Energy Flow Sankey Diagram">
                    {/* Left Source Node */}
                    <rect x={16} y={24} width={22} height={sankeyLeftH} rx={6} fill="#1f2937" />
                    <text x={16} y={14} fontSize={11} fontWeight={600} fill="#1f2937">
                      Grid Input ({(audit.totals.inputW / 1000).toFixed(2)} kW)
                    </text>

                    {/* Curved Flows + Right Target Nodes */}
                    {sankeyPaths.map((p) => {
                      const x0 = 38;
                      const x1 = 310;
                      const mx = (x0 + x1) / 2;
                      const pathD = [
                        `M ${x0},${p.sourceY}`,
                        `C ${mx},${p.sourceY} ${mx},${p.y1} ${x1},${p.y1}`,
                        `L ${x1},${p.y1 + p.h}`,
                        `C ${mx},${p.y1 + p.h} ${mx},${p.sourceY + p.h} ${x0},${p.sourceY + p.h}`,
                        'Z',
                      ].join(' ');
                      return (
                        <g key={p.target}>
                          <path d={pathD} fill={p.color} fillOpacity={0.35} />
                          <rect x={x1} y={p.y1} width={16} height={p.h} rx={4} fill={p.color} />
                          <text x={x1 + 24} y={p.y1 + p.h / 2 + 4} fontSize={11} fontWeight={600} fill="#1f2937">
                            {p.label}: {(p.valueW / 1000).toFixed(2)} kW ({p.sharePct}%)
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </section>

                {/* Chart 2: Zone Efficiency Comparison Bar Chart */}
                <section className="rounded-[16px] border hairline bg-white p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
                      <BarChart3 className="h-4 w-4 text-[#f5b623]" />
                      2. Zone Power & Utilization Efficiency Comparison
                    </h3>
                    <span className="text-[11px] text-dust">6 Campus Zones</span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {audit.zoneData.map((z) => {
                      const barPct = (z.inputW / maxZoneW) * 100;
                      const usefulShare = z.inputW > 0 ? (z.usefulW / z.inputW) * 100 : 0;
                      return (
                        <button
                          key={z.zone}
                          type="button"
                          onClick={() => { setSearchQuery(z.zone); setVarFilter('all'); setSourceFilter('all'); setTab('database'); }}
                          className="block w-full rounded-[10px] p-1 text-left text-[11.5px] transition-colors hover:bg-ink/[0.03]"
                          title={`Click to inspect ${z.zone} records in Audit Database`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-ink">{z.zone} <span className="text-dust">({z.rooms})</span></span>
                            <span className="tabular-nums text-crater">
                              {(z.inputW / 1000).toFixed(2)} kW · <strong className="text-calm">{z.efficiencyPct}% eff.</strong> · {z.avgCo2Ppm} ppm
                            </span>
                          </div>
                          <div className="mt-1 h-3.5 w-full overflow-hidden rounded-full bg-ink/[0.07]">
                            <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${barPct}%` }}>
                              <div className="h-full bg-[#2d9d78]" style={{ width: `${usefulShare}%` }} title={`Useful: ${z.usefulW} W`} />
                              <div className="h-full bg-[#f5b623]" style={{ width: `${100 - usefulShare}%` }} title={`Waste: ${z.wasteW} W`} />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-[11px] text-crater">
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#2d9d78]" />Useful Occupied Load</span>
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#f5b623]" />Unoccupied Standby Waste</span>
                  </div>
                </section>
              </div>

              {/* Chart 3: 24-Hour Time-Series Trend */}
              <section className="rounded-[16px] border hairline bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-[13.5px] font-semibold text-ink">
                    <Activity className="h-4 w-4 text-[#c9532b]" />
                    3. 24-Hour Load, Useful Delivery & Post-17:40 Waste Trend
                  </h3>
                  <div className="flex items-center gap-4 text-[11px] text-crater">
                    <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-ink/40" />Baseline Input (kW)</span>
                    <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#f5b623]" />Simulated Input (kW)</span>
                    <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#2d9d78]" />Useful Occupied Load (kW)</span>
                  </div>
                </div>
                <svg viewBox={`0 0 ${tsW} ${tsH}`} className="mt-2 w-full" role="img" aria-label="24-Hour Energy Trend">
                  {/* Post-17:40 highlight band */}
                  <rect
                    x={xOf(17.7)}
                    y={padT}
                    width={xOf(21) - xOf(17.7)}
                    height={plotH}
                    fill="#d94848"
                    fillOpacity={0.07}
                  />
                  <text x={xOf(17.8)} y={padT + 11} fontSize={9.5} fill="#c9532b" fontWeight={600}>
                    Post-17:40 Empty-Room Window
                  </text>

                  {/* Y-axis gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                    const y = padT + plotH * (1 - frac);
                    const val = (maxSeriesKw * frac).toFixed(0);
                    return (
                      <g key={frac}>
                        <line x1={padL} y1={y} x2={tsW - padR} y2={y} stroke="#1f2937" strokeOpacity={0.08} />
                        <text x={padL - 6} y={y + 3} fontSize={9.5} textAnchor="end" fill="#6b7280">{val} kW</text>
                      </g>
                    );
                  })}

                  {/* X-axis ticks */}
                  {[0, 4, 8, 12, 16, 18, 20, 23].map((h) => (
                    <text key={h} x={xOf(h)} y={tsH - 6} fontSize={9.5} textAnchor="middle" fill="#6b7280">
                      {String(h).padStart(2, '0')}:00
                    </text>
                  ))}

                  {/* Useful area */}
                  <path d={areaPath(audit.hourlySeries.map((p) => p.usefulKw))} fill="#2d9d78" fillOpacity={0.14} />
                  {/* Baseline dashed */}
                  <path
                    d={linePath(audit.hourlySeries.map((p) => p.baselineInputKw))}
                    fill="none"
                    stroke="#6b7280"
                    strokeWidth={1.6}
                    strokeDasharray="4 3"
                  />
                  {/* Simulated input */}
                  <path
                    d={linePath(audit.hourlySeries.map((p) => p.simulatedInputKw))}
                    fill="none"
                    stroke="#f5b623"
                    strokeWidth={2.4}
                  />
                  {/* Useful occupied */}
                  <path
                    d={linePath(audit.hourlySeries.map((p) => p.usefulKw))}
                    fill="none"
                    stroke="#2d9d78"
                    strokeWidth={2}
                  />
                </svg>
              </section>
            </div>
          )}

          {tab === 'database' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border hairline bg-white p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dust" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter space_id, name, zone..."
                      className="h-9 rounded-full border hairline bg-[#f8f9fb] pl-8 pr-3 text-[12.5px] text-ink outline-none focus:border-ink/30"
                    />
                  </div>
                  <select
                    value={varFilter}
                    onChange={(e) => setVarFilter(e.target.value as 'all' | AuditVariableName)}
                    aria-label="Filter by variable"
                    className="h-9 rounded-full border hairline bg-[#f8f9fb] px-3 text-[12.5px] text-ink outline-none"
                  >
                    {VARIABLE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                  <select
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value as 'all' | AuditSourceType)}
                    aria-label="Filter by source type"
                    className="h-9 rounded-full border hairline bg-[#f8f9fb] px-3 text-[12.5px] text-ink outline-none"
                  >
                    <option value="all">All Sources</option>
                    <option value="measured">measured</option>
                    <option value="estimated">estimated</option>
                    <option value="cited">cited</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => triggerDownload('mac-energy-audit-db.csv', auditRecordsToCsv(filteredRecords), 'text/csv;charset=utf-8')}
                    className="flex h-9 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12px] font-medium text-white hover:bg-ink-soft"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Export CSV ({filteredRecords.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerDownload('mac-energy-audit-db.json', JSON.stringify(filteredRecords, null, 2), 'application/json')}
                    className="flex h-9 items-center gap-1.5 rounded-full border hairline bg-white px-3.5 text-[12px] font-medium text-ink hover:border-ink/25"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export JSON
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-[16px] border hairline bg-white">
                <div className="max-h-[55dvh] overflow-auto">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead className="sticky top-0 border-b hairline bg-[#f8f9fb] text-[11px] font-semibold uppercase tracking-wider text-crater">
                      <tr>
                        <th className="px-3.5 py-2.5">space_id</th>
                        <th className="px-3.5 py-2.5">variable</th>
                        <th className="px-3.5 py-2.5">value</th>
                        <th className="px-3.5 py-2.5">unit</th>
                        <th className="px-3.5 py-2.5">uncertainty</th>
                        <th className="px-3.5 py-2.5">source_type</th>
                        <th className="px-3.5 py-2.5">method</th>
                        <th className="px-3.5 py-2.5">timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink/[0.05]">
                      {filteredRecords.slice(0, 200).map((r) => (
                        <tr key={r.record_id} className="hover:bg-ink/[0.02]">
                          <td className="px-3.5 py-2 font-semibold text-ink">
                            <button
                              type="button"
                              onClick={() => { onSelectSpace(r.space_id); onClose(); }}
                              className="underline decoration-ink/25 underline-offset-2 hover:decoration-ink"
                            >
                              {r.space_id}
                            </button>
                          </td>
                          <td className="px-3.5 py-2 font-mono text-[11.5px] text-ink">{r.variable}</td>
                          <td className="px-3.5 py-2 font-semibold tabular-nums text-ink">{r.value}</td>
                          <td className="px-3.5 py-2 text-crater">{r.unit}</td>
                          <td className="px-3.5 py-2 tabular-nums text-crater">{r.uncertainty}</td>
                          <td className="px-3.5 py-2">
                            <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${SOURCE_BADGE[r.source_type]}`}>
                              {r.source_type}
                            </span>
                          </td>
                          <td className="max-w-xs truncate px-3.5 py-2 text-crater" title={r.method}>{r.method}</td>
                          <td className="whitespace-nowrap px-3.5 py-2 font-mono text-[11px] text-dust">{r.timestamp.slice(0, 19)}Z</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredRecords.length > 200 && (
                  <div className="border-t hairline bg-[#f8f9fb] px-4 py-2 text-[11.5px] text-crater">
                    Showing first 200 of {filteredRecords.length} records. Use filters or Export CSV/JSON for the complete dataset.
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'report' && (
            <article className="mx-auto max-w-4xl space-y-6 rounded-[18px] border hairline bg-white p-6 text-[13.5px] leading-relaxed text-ink md:p-8">
              <header className="border-b hairline pb-4">
                <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#8a5d00]">
                  Product 2 · Energy Cycle Model Report
                </div>
                <h3 className="mt-1 text-[22px] font-semibold tracking-[-0.02em]">
                  Moonshot Academy Campus Lighting-to-Thermal-Comfort Energy Cycle Audit
                </h3>
                <p className="mt-1 text-[12.5px] text-crater">
                  Driving Question: <em>Is our campus using energy efficiently?</em> · Spatial System: FF-01 ({audit.totals.rooms} lit spaces)
                </p>
              </header>

              <section>
                <h4 className="text-[15px] font-semibold">1. System Boundary</h4>
                <p className="mt-1.5 text-crater">
                  <strong>Included:</strong> Grid electrical input to indoor LED lighting across all {audit.totals.rooms} active FF-01 spaces
                  (30 surveyed classrooms at 12 × 40 W panels, 1 counted cafeteria at 24 fittings, and 74 area-estimated rooms; total nameplate load {(audit.totals.fullLoadW / 1000).toFixed(2)} kW),
                  conversion into useful desktop illuminance vs. sensible thermal dissipation into room air, indoor thermal/CO₂ comfort state, and occupied utilization efficiency over a 13-hour operating day (08:00–21:00).
                </p>
                <p className="mt-1.5 text-crater">
                  <strong>Excluded:</strong> Central HVAC chiller electricity, kitchen gas, plug loads, and outdoor site lighting, because sub-metered circuit data for those loads is not yet integrated into the FF-01 spatial atlas.
                </p>
              </section>

              <section>
                <h4 className="text-[15px] font-semibold">2. Seven Indispensable Variables</h4>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-crater">
                  <li><code>electrical_input_w</code> (W): Primary energy input; removing it eliminates the cost and power baseline.</li>
                  <li><code>illuminance_lux</code> (lx): Useful physical service delivered to learners; removing it reduces the audit to blind power cutting without visual comfort verification.</li>
                  <li><code>thermal_loss_w</code> (W): 75% of LED electrical input becomes sensible heat gain, explaining why over-lit rooms increase cooling demand.</li>
                  <li><code>ambient_temp_c</code> (°C) &amp; <code>relative_humidity_pct</code> (%): Thermal comfort state linking waste heat to HVAC load.</li>
                  <li><code>co2_ppm</code> (ppm): Occupancy and ventilation adequacy proxy; distinguishes occupied learning from empty-room waste.</li>
                  <li><code>utilization_efficiency_pct</code> (%): Ratio of useful occupied energy to total input; directly answers the Driving Question.</li>
                </ul>
              </section>

              <section>
                <h4 className="text-[15px] font-semibold">3. Mathematical Quantification, Regression &amp; Carbon Impact (PHC-1)</h4>
                <div className="mt-2 rounded-[12px] bg-[#f8f9fb] p-3.5 font-mono text-[12px] text-ink">
                  <div>P_elec = N_lamps × 40 W = {(audit.totals.inputW / 1000).toFixed(2)} kW (instantaneous nameplate load)</div>
                  <div>E_24h  = Σ P(t)·Δt = {audit.totals.dailyKwh} kWh/day ({audit.totals.annualKwh.toLocaleString('en-US')} kWh / 180-day school year)</div>
                  <div>CO2    = E_24h × 0.581 kg CO₂/kWh = {audit.totals.dailyCo2Kg} kg/day ({(audit.totals.annualCo2Kg / 1000).toFixed(2)} t CO₂/year, North China Grid)</div>
                  <div>E_lux  = (P_elec × 100 lm/W × UF 0.62 × MF 0.85) / Area_m2</div>
                  <div>Q_heat = P_elec × (1 - 0.25) = {(audit.totals.thermalLossW / 1000).toFixed(2)} kW (sensible heat gain)</div>
                  <div>OLS Regression (n={audit.areaPowerRegression.n}): P_elec = {audit.areaPowerRegression.slope}·Area_m2 + ({audit.areaPowerRegression.intercept}) W, R² = {audit.areaPowerRegression.rSquared}</div>
                  <div>η_util = (P_useful_occupied / P_elec) × 100% = {audit.totals.utilizationEfficiencyPct}% · η_net = {audit.totals.netSystemEfficiencyPct}%</div>
                </div>
              </section>

              <section>
                <h4 className="text-[15px] font-semibold">4. Bottleneck Identification</h4>
                <p className="mt-1.5 text-crater">
                  Two structural bottlenecks dominate campus energy loss: (1) <strong>Physical conversion loss</strong> — ~75% of LED electrical input dissipates as heat rather than visible light; and (2) <strong>Unoccupied standby waste</strong> — under current baseline operation, <strong>{audit.totals.bottleneckZone}</strong> exhibits the lowest utilization efficiency ({audit.totals.bottleneckEfficiencyPct}%), while post-17:40 empty classrooms account for {(audit.totals.dailyWasteKwh).toFixed(1)} kWh/day (¥{audit.totals.dailyWasteCostYuan}/day) of avoidable waste.
                </p>
              </section>

              <section>
                <h4 className="text-[15px] font-semibold">5. Testable Improvement Hypotheses &amp; Predictions</h4>
                <div className="mt-2 grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {AUDIT_HYPOTHESES.map((h) => (
                    <div key={h.id} className="rounded-[12px] border hairline p-3">
                      <div className="font-semibold text-ink">{h.code}: {h.title}</div>
                      <p className="mt-1 text-[12px] text-crater">{h.mechanism}</p>
                      <div className="mt-1.5 text-[11.5px] font-medium text-calm">Predicted impact: ~{h.expectedSavingPct}% reduction</div>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <h4 className="text-[15px] font-semibold">6. Assumptions, Limitations &amp; AI Disclosure</h4>
                <p className="mt-1.5 text-crater">
                  <strong>Limitations:</strong> Non-classroom spaces (74 rooms) use area-density lamp estimates (±20% uncertainty); only M104 currently streams live hardware sensor readings (<code>measured</code>), while other rooms use Cycle 1 baseline values (<code>cited</code>). Occupancy profiles are schedule-derived rather than camera/PIR counted.
                </p>
                <p className="mt-1.5 flex items-start gap-1.5 text-crater">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#c98a00]" />
                  <span>
                    <strong>AI Usage Disclosure:</strong> AI assistance was used to structure the TypeScript energy balance model, SVG chart components, and English database schema; all physical constants, room counts, and FF-01 spatial areas are grounded in the repository&apos;s Lighting Audit Dataset and verified by automated unit tests.
                  </span>
                </p>
              </section>
            </article>
          )}
        </div>
      </div>
    </div>
  );
};
