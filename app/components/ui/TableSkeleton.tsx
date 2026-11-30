// Placeholder rows shown while a table loads. Use inside <ResponsiveTable>.
export default function TableSkeleton({ columns, rows = 5 }: { columns: number; rows?: number }) {
  return <>{Array.from({ length: rows }, (_, row) => (
    <tr key={row} className="ui-skeleton-row" aria-hidden="true">
      {Array.from({ length: columns }, (_, cell) => <td key={cell}><span className="ui-skeleton" style={{ width: `${55 + ((row * 7 + cell * 13) % 40)}%` }} /></td>)}
    </tr>
  ))}</>;
}
