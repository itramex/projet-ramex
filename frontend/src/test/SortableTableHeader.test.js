import { describe, expect, it } from 'vitest';
import { sortRows } from '../utils/sortRows';

describe('sortRows', () => {
  it('sorts numbers in both directions and keeps empty values at the end', () => {
    const rows = [{ value: 10 }, { value: null }, { value: 2 }];

    expect(sortRows(rows, { key: 'value', direction: 'asc' }).map(row => row.value))
      .toEqual([2, 10, null]);
    expect(sortRows(rows, { key: 'value', direction: 'desc' }).map(row => row.value))
      .toEqual([10, 2, null]);
  });
});
