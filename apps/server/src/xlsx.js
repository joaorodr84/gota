// Reads the cell values of an .xlsx or .xlsm file: a zip of XML files. Only what an import needs:
// sheet names and the value of each cell. Macros and formulas are never run; a formula's cell
// gives the value the spreadsheet last saved.
import { inflateRawSync } from 'node:zlib';
import { LIMITS } from './limits.js';

// A small upload can unpack to gigabytes; no part of a household's workbook is near this.
const MAX_PART = 20 * 1024 * 1024;
const MAX_PARTS = 500;
// All parts together, because 500 parts of 20 MB each is 10 GB from a few hundred KB of zip.
const MAX_TOTAL = LIMITS.workbookUnpackedBytes;

/** The files in the zip, by name, each unpacked only when asked for. */
function unzip(buffer) {
  // The index is at the end, found by its signature after at most a 64 KB comment.
  let end = buffer.length - 22;
  while (end >= 0 && end > buffer.length - 66_000 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0 || buffer.readUInt32LE(end) !== 0x06054b50) throw new Error('not a zip file');

  const count = buffer.readUInt16LE(end + 10);
  if (count > MAX_PARTS) throw new Error('too many parts');
  const parts = new Map();
  let unpacked = 0;
  let at = buffer.readUInt32LE(end + 16);
  for (let i = 0; i < count; i += 1) {
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    parts.set(name, () => {
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + size);
      let text;
      if (method === 0) text = data.toString('utf8');
      else if (method === 8) text = inflateRawSync(data, { maxOutputLength: MAX_PART }).toString('utf8');
      else throw new Error('unknown compression');
      unpacked += text.length;
      if (unpacked > MAX_TOTAL) throw new Error('unpacks to too much');
      return text;
    });
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return parts;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) =>
  text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, entity) => {
    if (entity[0] !== '#') return NAMED[entity] ?? whole;
    return String.fromCodePoint(entity[1] === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1)));
  });

const attribute = (tag, name) => decode(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1] ?? '');
/** The text of every <t> inside, without the phonetic readings some languages add. */
const textOf = (xml) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('');

/** Sheets in workbook order: { name, cells: Map("B5" -> string | number | boolean) }. */
export function readWorkbook(buffer) {
  const parts = unzip(buffer);
  const read = (name) => {
    if (!parts.has(name)) throw new Error(`missing ${name}`);
    return parts.get(name)();
  };
  const shared = parts.has('xl/sharedStrings.xml')
    ? [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]))
    : [];
  const targets = new Map(
    [...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*?)\/?>/g)]
      .map((m) => [attribute(m[1], 'Id'), attribute(m[1], 'Target')]),
  );

  return [...read('xl/workbook.xml').matchAll(/<sheet\b([^>]*?)\/?>/g)].map((sheet) => {
    const target = targets.get(attribute(sheet[1], 'r:id')) ?? '';
    const xml = read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const cells = new Map();
    for (const [, tag, body = ''] of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const type = attribute(tag, 't');
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value;
      if (type === 'inlineStr') value = textOf(body);
      else if (raw === undefined) continue;
      else if (type === 's') value = shared[Number(raw)];
      else if (type === 'str') value = decode(raw);
      else if (type === 'b') value = raw === '1';
      else if (type === 'e') continue;
      else value = Number(raw);
      if (value !== '' && value !== undefined) cells.set(attribute(tag, 'r'), value);
    }
    return { name: attribute(sheet[1], 'name'), cells };
  });
}
