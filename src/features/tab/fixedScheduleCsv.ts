import { fixedScheduleForDay, type FixedScheduleDocument } from './calendar';

const columns = ['record_type', 'id', 'room_id', 'title', 'weekday', 'week_pattern', 'starts_on', 'ends_on', 'start', 'end', 'date', 'exception_type', 'rule_id', 'destination_room_id'] as const;
export const FIXED_SCHEDULE_CSV_COLUMNS = columns;

function parseRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === ',') { row.push(field.trim()); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field.trim());
      if (row.some((value) => value !== '')) rows.push(row);
      row = []; field = '';
    } else field += char;
  }
  if (quoted) throw new Error('CSV_QUOTE_NOT_CLOSED');
  row.push(field.trim());
  if (row.some((value) => value !== '')) rows.push(row);
  return rows;
}

/** Parse the documented MAC CSV contract into the same normalized Fixed document used by JSON import. */
export function parseFixedScheduleCsv(input: string): FixedScheduleDocument {
  const text = input.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const metadata = new Map<string, string>();
  let headerIndex = 0;
  for (; headerIndex < lines.length; headerIndex += 1) {
    const line = lines[headerIndex].trim();
    if (!line) continue;
    if (line === '# MAC Fixed Schedule CSV v1') continue;
    if (!line.startsWith('#')) break;
    const separator = line.indexOf('=');
    if (separator < 2) throw new Error('CSV_METADATA_INVALID');
    const key = line.slice(1, separator).trim();
    if (metadata.has(key)) throw new Error(`CSV_METADATA_DUPLICATE:${key}`);
    metadata.set(key, line.slice(separator + 1).trim());
  }
  const requiredMetadata = ['room_id', 'mode', 'data_state', 'valid_from', 'valid_through', 'week_anchor', 'anchor_week_pattern'];
  const missing = requiredMetadata.filter((key) => !metadata.get(key));
  if (missing.length) throw new Error(`CSV_METADATA_MISSING:${missing.join(',')}`);
  const table = parseRows(lines.slice(headerIndex).join('\n'));
  const header = table.shift()?.map((value) => value.toLowerCase());
  if (!header || columns.some((column) => !header.includes(column))) throw new Error('CSV_HEADER_INVALID');
  if (new Set(header).size !== header.length) throw new Error('CSV_HEADER_DUPLICATE');
  const roomId = metadata.get('room_id')!;
  const value = (cells: string[], name: string) => cells[header.indexOf(name)] ?? '';
  const rules: FixedScheduleDocument['rules'] = [];
  const exceptions: FixedScheduleDocument['exceptions'] = [];
  for (const [rowIndex, cells] of table.entries()) {
    if (cells.length !== header.length) throw new Error(`CSV_COLUMN_COUNT:${rowIndex + 2}`);
    const recordType = value(cells, 'record_type');
    const id = value(cells, 'id');
    if (value(cells, 'room_id') !== roomId) throw new Error(`CSV_ROOM_SCOPE:${rowIndex + 2}`);
    if (recordType === 'rule') {
      const weekday = Number(value(cells, 'weekday'));
      const weekPattern = value(cells, 'week_pattern') || 'every';
      if (!Number.isInteger(weekday) || !['every', 'odd', 'even'].includes(weekPattern)) throw new Error(`CSV_RULE_INVALID:${rowIndex + 2}`);
      rules.push({ id, roomId, title: value(cells, 'title'), weekday, weekPattern: weekPattern as 'every' | 'odd' | 'even', startsOn: value(cells, 'starts_on'), endsOn: value(cells, 'ends_on'), start: value(cells, 'start'), end: value(cells, 'end') });
    } else if (recordType === 'exception') {
      const type = value(cells, 'exception_type');
      if (!['cancel', 'move', 'replace', 'add'].includes(type)) throw new Error(`CSV_EXCEPTION_INVALID:${rowIndex + 2}`);
      exceptions.push({ id, roomId, date: value(cells, 'date'), type: type as FixedScheduleDocument['exceptions'][number]['type'], ...(value(cells, 'rule_id') ? { ruleId: value(cells, 'rule_id') } : {}), ...(value(cells, 'title') ? { title: value(cells, 'title') } : {}), ...(value(cells, 'start') ? { start: value(cells, 'start') } : {}), ...(value(cells, 'end') ? { end: value(cells, 'end') } : {}), ...(value(cells, 'destination_room_id') ? { destinationRoomId: value(cells, 'destination_room_id') } : {}) });
    } else throw new Error(`CSV_RECORD_TYPE:${rowIndex + 2}`);
  }
  if (!rules.length && !exceptions.length) throw new Error('CSV_NO_SCHEDULE_ROWS');
  const mode = metadata.get('mode');
  const dataState = metadata.get('data_state');
  const anchorPattern = metadata.get('anchor_week_pattern');
  if (!['demo', 'production'].includes(mode!) || !['valid', 'stale', 'unavailable'].includes(dataState!) || !['odd', 'even'].includes(anchorPattern!)) throw new Error('CSV_METADATA_VALUE_INVALID');
  const document: FixedScheduleDocument = {
    schemaVersion: 1, source: { type: 'fixed', mode: mode as 'demo' | 'production' }, timezone: 'Asia/Shanghai',
    dataState: dataState as FixedScheduleDocument['dataState'], validFrom: metadata.get('valid_from')!, validThrough: metadata.get('valid_through')!,
    weekAnchor: metadata.get('week_anchor')!, anchorWeekPattern: anchorPattern as 'odd' | 'even', rules, exceptions,
  };
  fixedScheduleForDay(document, roomId, document.validFrom);
  return document;
}

function csvCell(value: string) { return `"${value.replaceAll('"', '""')}"`; }

function xmlText(value: string): string {
  return value.replace(/&#(x[\da-f]+|\d+);/gi, (_, code: string) => String.fromCodePoint(code[0]?.toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : Number(code)))
    .replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" })[entity]!);
}

function attributes(tag: string): Record<string, string> {
  return Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((match) => [match[1], xmlText(match[2] ?? match[3] ?? '')]));
}

function xmlValue(block: string): string {
  return [...block.matchAll(/<(?:[\w.-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?t\s*>/g)].map((match) => xmlText(match[1])).join('');
}

function resolveWorkbookTarget(target: string): string {
  const parts: string[] = [];
  for (const part of (target.startsWith('/') ? target.slice(1) : `xl/${target}`).split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') { if (!parts.length) throw new Error('XLSX_SHEET_PATH_INVALID'); parts.pop(); }
    else parts.push(part);
  }
  const path = parts.join('/');
  if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(path)) throw new Error('XLSX_SHEET_PATH_INVALID');
  return path;
}

function sheetRows(xml: string, sharedStrings: string[]): string[][] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('XLSX_XML_UNSAFE');
  const matches = [...xml.matchAll(/<(?:[\w.-]+:)?row\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?row\s*>/g)];
  if (matches.length > 2_000) throw new Error('XLSX_ROW_LIMIT');
  return matches.map((rowMatch) => {
    const cells: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<(?:[\w.-]+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w.-]+:)?c\s*>)/g)) {
      const attrs = attributes(cellMatch[0].match(/^<[^>]+>/)?.[0] ?? '');
      const address = attrs.r?.match(/^[A-Z]+/i)?.[0];
      if (!address) throw new Error('XLSX_CELL_REFERENCE_INVALID');
      const column = [...address.toUpperCase()].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0);
      if (column > 32) throw new Error('XLSX_COLUMN_LIMIT');
      const body = cellMatch[2] ?? '';
      if (/<(?:[\w.-]+:)?f\b/.test(body) || attrs.t === 'e') throw new Error('XLSX_FORMULA_OR_ERROR_CELL');
      let value = '';
      if (attrs.t === 's') {
        const index = Number(body.match(/<(?:[\w.-]+:)?v\b[^>]*>(\d+)<\//)?.[1]);
        if (!Number.isInteger(index) || index < 0 || index >= sharedStrings.length) throw new Error('XLSX_SHARED_STRING_INVALID');
        value = sharedStrings[index];
      } else if (attrs.t === 'inlineStr') value = xmlValue(body);
      else {
        const raw = body.match(/<(?:[\w.-]+:)?v\b[^>]*>([\s\S]*?)<\//)?.[1] ?? '';
        value = xmlText(raw);
      }
      cells[column - 1] = value;
    }
    return cells;
  });
}

/** Read the small, non-macro MAC workbook subset; ZIP/XML limits keep untrusted uploads bounded. */
export async function parseFixedScheduleXlsx(input: ArrayBuffer): Promise<FixedScheduleDocument> {
  if (input.byteLength === 0 || input.byteLength > 262_144) throw new Error('XLSX_FILE_SIZE_LIMIT');
  const { unzipSync } = await import('fflate');
  let expandedSize = 0;
  let extractedCount = 0;
  const files = unzipSync(new Uint8Array(input), { filter: (file) => {
    const allowed = file.name === 'xl/workbook.xml' || file.name === 'xl/_rels/workbook.xml.rels' || file.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(file.name);
    if (!allowed) return false;
    if (file.originalSize > 2 * 1024 * 1024 || file.originalSize > Math.max(65_536, file.size * 100)) throw new Error('XLSX_COMPRESSION_RATIO_LIMIT');
    extractedCount += 1;
    expandedSize += file.originalSize;
    if (extractedCount > 12 || expandedSize > 3 * 1024 * 1024) throw new Error('XLSX_EXPANDED_SIZE_LIMIT');
    return true;
  } });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const read = (name: string) => files[name] ? decoder.decode(files[name]) : '';
  const workbookXml = read('xl/workbook.xml');
  const relationsXml = read('xl/_rels/workbook.xml.rels');
  if (!workbookXml || !relationsXml || /<!DOCTYPE|<!ENTITY/i.test(workbookXml + relationsXml)) throw new Error('XLSX_TEMPLATE_INVALID');
  const relations = new Map([...relationsXml.matchAll(/<(?:[\w.-]+:)?Relationship\b[^>]*\/?\s*>/g)].map((match) => {
    const attrs = attributes(match[0]);
    return [attrs.Id, attrs.Target];
  }));
  const sheets = new Map([...workbookXml.matchAll(/<(?:[\w.-]+:)?sheet\b[^>]*\/?\s*>/g)].map((match) => {
    const attrs = attributes(match[0]);
    const relationId = attrs['r:id'] ?? attrs.id;
    const target = relations.get(relationId);
    return [attrs.name, target ? resolveWorkbookTarget(target) : ''];
  }));
  const metadataPath = sheets.get('Metadata');
  const schedulePath = sheets.get('Schedule');
  if (!metadataPath || !schedulePath || metadataPath === schedulePath || !files[metadataPath] || !files[schedulePath]) throw new Error('XLSX_TEMPLATE_INVALID');
  const sharedXml = read('xl/sharedStrings.xml');
  if (/<!DOCTYPE|<!ENTITY/i.test(sharedXml)) throw new Error('XLSX_XML_UNSAFE');
  const sharedStrings = [...sharedXml.matchAll(/<(?:[\w.-]+:)?si\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?si\s*>/g)].map((match) => xmlValue(match[1]));
  const metadataRows = sheetRows(read(metadataPath), sharedStrings);
  const scheduleRows = sheetRows(read(schedulePath), sharedStrings);
  if (metadataRows[0]?.[0]?.trim() !== 'MAC Fixed Schedule XLSX v1') throw new Error('XLSX_TEMPLATE_INVALID');
  if (metadataRows[1]?.[0]?.trim().toLowerCase() !== 'key' || metadataRows[1]?.[1]?.trim().toLowerCase() !== 'value') throw new Error('XLSX_METADATA_HEADER_INVALID');
  const directives = ['# MAC Fixed Schedule CSV v1'];
  for (const [index, row] of metadataRows.slice(2).entries()) {
    const key = row[0]; const raw = row[1];
    if (!key && !raw) continue;
    if (!key || !raw || row.length > 2) throw new Error(`XLSX_METADATA_VALUE:${index + 3}`);
    directives.push(`# ${key.trim()}=${raw.trim()}`);
  }
  const header = scheduleRows[0]?.map((value) => value.trim()) ?? [];
  if (header.length !== columns.length || header.some((value, index) => value !== columns[index])) throw new Error('XLSX_SCHEDULE_HEADER_INVALID');
  const rows = [header, ...scheduleRows.slice(1).filter((row) => row.some(Boolean)).map((row, index) => {
    if (row.length > header.length) throw new Error(`XLSX_COLUMN_COUNT:${index + 2}`);
    return Array.from({ length: header.length }, (_, column) => {
      const value = row[column] ?? '';
      if ((header[column] === 'start' || header[column] === 'end') && /^\d+(?:\.\d+)?$/.test(value)) {
        const serial = Number(value);
        if (serial < 0 || serial >= 1) throw new Error(`XLSX_TIME_VALUE:${index + 2}:${column + 1}`);
        const minutes = Math.round(serial * 1440);
        return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
      }
      return value;
    });
  })];
  return parseFixedScheduleCsv(`${directives.join('\n')}\n${rows.map((row) => row.map(csvCell).join(',')).join('\n')}`);
}
