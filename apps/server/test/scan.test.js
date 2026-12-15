import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wordsFromTsv } from '../src/scan.js';

// A row of tesseract's table: level, page, block, paragraph, line, word, left, top, width, height, confidence, text.
const row = (line, word, left, top, width, text) => [5, 1, 1, 1, line, word, left, top, width, 40, 90, text].join('\t');

test('words become cells with one baseline, in PDF points', () => {
  const tsv = [
    'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
    row(1, 1, 300, 1000, 200, 'Colesterol'),
    row(1, 2, 512, 1004, 100, 'Total'),
    row(1, 3, 1200, 998, 60, '180'),
    row(2, 1, 1300, 1100, 40, '—'),
    row(2, 2, 1400, 1100, 40, ' '),
    row(3, 1, 1600, 1200, 200, '70 = 110'),
  ].join('\n');
  assert.deepEqual(wordsFromTsv(tsv), [
    { x: 72, y: 250, text: 'Colesterol Total' },
    { x: 288, y: 250, text: '180' },
    { x: 312, y: 274, text: '-' },
    { x: 384, y: 298, text: '70 - 110' },
  ]);
});
