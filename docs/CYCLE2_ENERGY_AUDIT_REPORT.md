# Cycle 2: Campus Energy Audit Report

**Driving Question**: *Is our campus using energy efficiently?*

This document summarizes how Moonshot Academy Campus (`MAC`) implements all three products of the Cycle 2 Performance Assessment (**Campus Energy Audit**):

1. **Product 1 — Campus Energy Audit Database** (`src/services/energyAuditModel.ts`, interactive table & CSV/JSON export inside the Energy Audit Modal):
   - Shares the exact FF-01 spatial grid IDs (`CAMPUS_SPACES` / `LIT_ROOMS`, 105 active spaces).
   - Tracks **7 indispensable variables** in English:
     - `electrical_input_w` (`W`)
     - `illuminance_lux` (`lx`)
     - `thermal_loss_w` (`W`)
     - `ambient_temp_c` (`degC`)
     - `relative_humidity_pct` (`%`)
     - `co2_ppm` (`ppm`)
     - `utilization_efficiency_pct` (`%`)
   - Every record contains `record_id`, `timestamp`, `space_id`, `space_name`, `zone`, `variable`, `value`, `unit`, `uncertainty`, `method`, and `source_type` (`measured` | `estimated` | `cited`).

2. **Product 2 — Energy Cycle Model Report** (interactive Report tab in `EnergyAuditModal.tsx` and this document):
   - **System Boundary**: Covers grid electrical input to indoor LED lighting across 105 FF-01 rooms (30 surveyed classrooms + 1 counted cafeteria + 74 area-estimated rooms, 47.28 kW full load), luminous delivery, sensible thermal dissipation (`75%` of electrical input), indoor thermal/CO₂ comfort state, and occupied utilization efficiency over a 13-hour operating day (`08:00–21:00`). Excludes central HVAC chiller power, kitchen gas, plug loads, and exterior lighting.
   - **Bottlenecks**: (a) ~75% physical conversion loss as sensible heat; (b) unoccupied standby waste, especially post-17:40 empty classrooms and low-utilization zones.
   - **Improvement Hypotheses (`H1`–`H4`)**:
     - `H1`: Post-17:40 unoccupied room shutoff (~28% impact)
     - `H2`: Daylight-linked 50% perimeter dimming (~16% impact)
     - `H3`: High-efficacy LED upgrade (`100 -> 130 lm/W`, ~23% electrical reduction)
     - `H4`: CO₂-coupled occupancy & ventilation control (~14% impact)

3. **Product 3 — Interactive Energy Audit Map & Dashboard** (`EnergyPanel.tsx`, `EnergyAuditModal.tsx`, `ContextDetailPanel.tsx`):
   - **Living Atlas Integration**: Clicking any lit room on the 3D/2D map opens its `Energy Audit Node · Cycle 2` card with variable values, `source_type`, and `uncertainty`.
   - **Reactive Updates**: Toggling room switches or `H1`–`H4` hypotheses immediately updates KPIs, database records, and all **3 statistical charts**:
     1. **Energy Flow Sankey Diagram**
     2. **Zone Power & Utilization Efficiency Bar Chart**
     3. **24-Hour Load, Useful Delivery & Post-17:40 Waste Time-Series Chart**

## Verification

```sh
npm run test:energy-audit
npm run lint
npm run build
```
