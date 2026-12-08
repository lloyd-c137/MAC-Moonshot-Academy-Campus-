import { fixedScheduleForDay, type FixedScheduleDocument } from './calendar';

const columns = ['record_type', 'id', 'room_id', 'title', 'weekday', 'week_pattern', 'starts_on', 'ends_on', 'start', 'end', 'date', 'exception_type', 'rule_id', 'destination_room_id'] as const;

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
