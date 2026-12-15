// A workbook built in memory, so no test needs a real one. Every value used with it is invented.
import { crc32, deflateRawSync } from 'node:zlib';

export function zip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = deflateRawSync(Buffer.from(content));
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc32(content), 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(Buffer.byteLength(content), 22);
    head.writeUInt16LE(Buffer.byteLength(name), 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    head.copy(entry, 10, 8, 30);
    entry.writeUInt32LE(offset, 42);
    local.push(head, Buffer.from(name), data);
    central.push(entry, Buffer.from(name));
    offset += head.length + Buffer.byteLength(name) + data.length;
  }
  const index = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, index, end]);
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** `sheets` is { name: { A1: 'text', B2: 5, C3: true } }. Strings go to the shared table. */
export function makeXlsx(sheets) {
  const shared = [];
  const cell = ([ref, value]) => {
    if (typeof value === 'string') {
      shared.push(value);
      return `<c r="${ref}" t="s"><v>${shared.length - 1}</v></c>`;
    }
    if (typeof value === 'boolean') return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
    return `<c r="${ref}" s="1"><v>${value}</v></c>`;
  };
  const names = Object.keys(sheets);
  const parts = names.map((name, i) => [
    `xl/worksheets/sheet${i + 1}.xml`,
    `<worksheet><sheetData><row><c r="Z99" s="2"/>${Object.entries(sheets[name]).map(cell).join('')}</row></sheetData></worksheet>`,
  ]);
  return zip([
    ['xl/workbook.xml', `<workbook><sheets>${names.map((n, i) => `<sheet name="${escape(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<Relationships>${names.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`],
    ...parts,
    ['xl/sharedStrings.xml', `<sst>${shared.map((s) => `<si><t>${escape(s)}</t></si>`).join('')}</sst>`],
  ]);
}

// 46000 is 9 December 2025.
export const exampleWorkbook = () =>
  makeXlsx({
    Resumo: {
      A1: 'Nome', A2: 'Exemplamina 20 mg (Marca Inventada)', B2: 1, E2: 0.5, G2: true, H2: 'jejum', J2: 56, N2: 'exemplo & teste',
      A3: 'Inventazol 2,5 mg', G3: true, J3: 30,
      A4: 'Paradol', G4: false,
    },
    'Prescrição base': { A1: 'Data da prescrição' },
    Stock: { A1: 'Nome' },
    '2030-01-15': {
      A1: 'Data da prescrição', B1: 47_498, B2: 'Dr. Exemplo', B3: 'Medicação habitual', B5: '0000 0000 0000 0000 000', B6: 123, B7: 45,
      B10: 'Exemplamina 20 mg (Marca Inventada)', C10: 3, D10: 47_863,
      B11: 'Desconhecido 1 mg', C11: 1, D11: 47_863,
      B12: 'Inventazol 2,5 mg', C12: 1.5, D12: 47_863,
      B23: 'Exemplo - texto para a farmácia',
    },
  });
