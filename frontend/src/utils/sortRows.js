export function sortRows(rows, sortConfig, getValue = (row, key) => row?.[key]) {
  if (!sortConfig?.key) return rows;

  const direction = sortConfig.direction === 'desc' ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index, value: getValue(row, sortConfig.key) }))
    .sort((left, right) => {
      const leftEmpty = left.value == null || left.value === '';
      const rightEmpty = right.value == null || right.value === '';
      if (leftEmpty || rightEmpty) {
        if (leftEmpty === rightEmpty) return left.index - right.index;
        return leftEmpty ? 1 : -1;
      }

      let comparison;
      if (typeof left.value === 'number' && typeof right.value === 'number') {
        comparison = left.value - right.value;
      } else if (typeof left.value === 'boolean' && typeof right.value === 'boolean') {
        comparison = Number(left.value) - Number(right.value);
      } else {
        comparison = String(left.value).localeCompare(String(right.value), undefined, {
          numeric: true,
          sensitivity: 'base',
        });
      }

      return comparison === 0 ? left.index - right.index : comparison * direction;
    })
    .map(({ row }) => row);
}
