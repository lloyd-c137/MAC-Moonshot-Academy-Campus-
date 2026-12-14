import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CAMPUS_SPACES } from '../src/data/floorplanData';
import { auditRecordsToCsv, computeEnergyAudit } from '../src/services/energyAuditModel';

const outDir = join(process.cwd(), 'data', 'energy-audit');
mkdirSync(outDir, { recursive: true });

const audit = computeEnergyAudit(CAMPUS_SPACES, {}, new Set(), new Date().toISOString());
const csvPath = join(outDir, 'mac-energy-audit-db.csv');
const jsonPath = join(outDir, 'mac-energy-audit-db.json');

// UTF-8 BOM ensures Excel and Feishu Sheet open English/UTF-8 symbols cleanly without encoding glitches.
writeFileSync(csvPath, `\uFEFF${auditRecordsToCsv(audit.records)}`, 'utf8');
writeFileSync(jsonPath, JSON.stringify(audit.records, null, 2), 'utf8');

console.log(`Exported ${audit.records.length} records (${audit.nodes.length} spaces) to:\n- ${csvPath}\n- ${jsonPath}`);
