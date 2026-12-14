# PHC-1 Artifact Reflection & Year 1 Defense Guide

**Artifact Title**: Moonshot Academy Campus (MAC) — Cycle 2 Campus Energy Audit  
**Course**: PHC-1 (*Puzzle of Human Civilization*) — Cycle 2 (*Explanation: Campus Energy Audit*)  
**Driving Question**: *Is our campus using energy efficiently?*  
**Live Deployment**: https://mac.moonshotacademy.space  
**Key Deliverables**:
- **Product 1 (Database)**: 735 English records across 105 FF-01 spaces (`data/energy-audit/mac-energy-audit-db.csv` & `.json`, plus in-app filterable table & CSV/JSON export).
- **Product 2 (Model Report)**: `docs/CYCLE2_ENERGY_AUDIT_REPORT.md` & interactive `Model Report` tab (System Boundary, 7 Variables, OLS Linear Regression, 24h Integration, Carbon Footprint, Bottlenecks, H1–H4 Hypotheses, Limitations & AI Disclosure).
- **Product 3 (Interactive Energy Audit Map & Dashboard)**: Overlaid on the 3D/2D FF-01 Living Atlas (`EnergyPanel.tsx`, `EnergyAuditModal.tsx`, `ContextDetailPanel.tsx`) with clickable uncertainty-annotated room nodes and 3 live charts (Sankey, Zone Efficiency Bar Chart with drill-down, 24-Hour Load & Waste Trend).

---

## 1. Mapping This Artifact to the Six Habits of Mind (Year 1 Defense)

Use these concrete, verifiable pieces of evidence from MAC when filling out your **PHC-1 Artifact Reflection Form** and presenting your **30-minute Year 1 Defense**:

1. **Curiosity**
   - *Evidence*: Moving beyond Cycle 1's isolated environmental snapshots (temperature, humidity, CO₂) to ask *why* energy disappears between the electrical grid and human comfort—tracing a 7-variable causal chain (`electrical_input_w` → `illuminance_lux` + `thermal_loss_w` → `ambient_temp_c` / `relative_humidity_pct` / `co2_ppm` → `utilization_efficiency_pct`).
2. **Imagination**
   - *Evidence*: Unifying a 3D CAD-reconstructed campus map, live M104 sensor API, lighting switchboard, and What-If hypothesis simulator (`H1`–`H4`) into one "Living" audit platform—so learners can literally switch off campus lights at night and watch carbon emissions, Sankey flows, and efficiency curves shift in real time.
3. **Growth Mindset**
   - *Evidence*: Iterative engineering and scientific debugging—catching and fixing real flaws during self-audit (e.g., discovering that `H1` post-17:40 shutoff didn't initially update `dailyKwh` until integrating the 24-hour curve; fixing Sankey ribbon alignment; fixing `Escape` key event propagation; writing automated invariants in `scripts/test_energy_audit.ts`).
4. **Strive for Excellence**
   - *Evidence*: Refusing to fake precision—every single record explicitly declares `source_type` (`measured` / `estimated` / `cited`) and `uncertainty` (`±5%` to `±25%`), backed by OLS linear regression (`Area → Power`), 100% Sankey energy conservation, North China Grid carbon conversion (`0.581 kg CO₂/kWh`), and automated CI/E2E verification.
5. **Self Caring**
   - *Evidence*: Scoping the system boundary honestly (excluding un-metered HVAC chillers and kitchen gas rather than overcommitting to impossible measurements) and building reproducible scripts (`npm run export:energy-audit`, `npm run test:energy-audit`) so work is sustainable and verifiable under deadline pressure.
6. **Empowering Empathy**
   - *Evidence*: Designing MAC for real MSA students, teachers, and operations staff—keeping the map accessible (keyboard support, reduced motion, color + text labels), protecting privacy (no student rosters or personal booking identities), and turning abstract climate/energy concepts into actionable campus savings (kWh, ¥, and tonnes of CO₂ per school year).

---

## 2. Suggested 6-Step Defense Storyline (Aligned with `test.jpg`)

1. **Who I Started As**: Started Cycle 2 with Cycle 1's raw environmental readings and a simple lighting wattage calculator—seeing numbers, not an energy system.
2. **The Challenge**: How do you connect electrical power, indoor lighting, waste heat, CO₂, and human occupancy across 105 real rooms without faking unmeasured data?
3. **Proof of Growth**: Live demo of `https://mac.moonshotacademy.space` → click `M104` to show live sensor vs. estimated uncertainties → open **Energy Audit Dashboard** → toggle `H1` + `H3` live to show real-time drop in `kWh/day` and `t CO₂/year`.
4. **The Growth Cycle**: Show how mechanism auditing exposed real bugs (24h integration gap for `H1`, Sankey alignment, modal keyboard conflict) and how each audit cycle made the model more rigorous.
5. **Who I Am Now**: A systems thinker who can build, test, and defend a transparent, data-honest digital tool for human civilization's energy questions.
6. **One Thing to Remember**: Every measurable difference hides an untraced energy path—and honest uncertainty is what makes a scientific model trustworthy.

---

## 3. Jury Q&A Defense Cheat Sheet (Mechanism Audit)

- **Q1: "Are all 105 rooms physically measured?"**  
  *Honest Answer*: No—and our database explicitly proves we don't hide this. 30 classrooms use surveyed rated lamp counts (`measured`, `±5%`), `A114` uses counted fittings (`±10%`), `M104` streams live SHT4x/SCD4x sensor data (`measured`, `±0.3 °C` / `±40 ppm`), and the remaining 74 rooms use area-density estimation (`estimated`, `±20%`) and Cycle 1 baselines (`cited`).
- **Q2: "Why did you include `thermal_loss_w` if this is a lighting audit?"**  
  *Honest Answer*: Because ~75% of LED electrical input dissipates as sensible heat into the classroom. Deleting `thermal_loss_w` hides the link between over-lighting and indoor temperature/HVAC cooling load.
- **Q3: "How can we verify your model isn't just hardcoded numbers?"**  
  *Honest Answer*: Two ways—(1) live in the browser, toggle any room switch or `H1`–`H4` and watch the 24h curve, Sankey flows, OLS regression, and CSV export recompute; (2) run `npm run test:energy-audit` in the repo to verify energy conservation, regression `R²`, and hypothesis deltas programmatically.
