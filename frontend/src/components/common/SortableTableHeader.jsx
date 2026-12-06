export default function SortableTableHeader({
  label,
  sortKey,
  sortConfig,
  onSort,
  className = '',
}) {
  const isActive = sortConfig?.key === sortKey;
  const ariaSort = isActive
    ? sortConfig.direction === 'desc' ? 'descending' : 'ascending'
    : 'none';

  return (
    <th scope="col" aria-sort={ariaSort} className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1 text-inherit hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-yellow"
      >
        <span>{label}</span>
        <span aria-hidden="true" className="text-gray-400">
          {isActive ? sortConfig.direction === 'desc' ? '↓' : '↑' : '↕'}
        </span>
      </button>
    </th>
  );
}
