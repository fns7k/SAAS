export type ParsedCsv = { headers: string[]; rows: string[][] };

export function parseCsv(source: string): ParsedCsv {
  const text = source.replace(/^\uFEFF/, '');
  const delimiters = [',', ';', '\t'];
  const counts = new Map(delimiters.map(value => [value, 0]));
  let firstRecordQuoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"' && text[index + 1] === '"' && firstRecordQuoted) {
      index++;
    } else if (character === '"') {
      firstRecordQuoted = !firstRecordQuoted;
    } else if (!firstRecordQuoted && (character === '\n' || character === '\r')) {
      break;
    } else if (!firstRecordQuoted && counts.has(character)) {
      counts.set(character, counts.get(character)! + 1);
    }
  }
  const delimiter = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
      } else {
        value += character;
      }
    } else if (character === '"' && value.length === 0) {
      quoted = true;
    } else if (character === delimiter) {
      row.push(value);
      value = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index++;
      row.push(value);
      if (row.some(cell => cell.trim())) rows.push(row);
      row = [];
      value = '';
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error('O CSV contém uma célula com aspas não fechadas.');
  row.push(value);
  if (row.some(cell => cell.trim())) rows.push(row);
  if (!rows.length) throw new Error('O CSV está vazio.');

  const headers = rows.shift()!.map(header => header.trim());
  if (headers.some(header => !header)) throw new Error('Todas as colunas precisam ter um cabeçalho.');
  if (new Set(headers.map(normalizeCsvHeader)).size !== headers.length)
    throw new Error('O arquivo contém cabeçalhos repetidos.');
  if (headers.length > 50) throw new Error('O CSV pode ter no máximo 50 colunas.');
  if (rows.length > 500) throw new Error('O CSV pode ter no máximo 500 registros por importação.');
  if (rows.some(record => record.length > headers.length))
    throw new Error('Uma ou mais linhas têm mais valores que o cabeçalho.');
  return { headers, rows: rows.map(record => headers.map((_, index) => record[index] ?? '')) };
}

export function normalizeCsvHeader(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}
