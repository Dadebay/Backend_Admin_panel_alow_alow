import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useI18n } from "@/src/shared/i18n";

/** The API owns filtering, ranking and pagination; only one page is rendered. */
export function AnalyticsTable<T>({
  columns,
  data,
  rowId,
  label,
}: {
  columns: ColumnDef<T>[];
  data: T[];
  rowId: (row: T) => string;
  label: string;
}) {
  const { t } = useI18n();
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    getRowId: rowId,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualFiltering: true,
    manualSorting: true,
  });
  return (
    <div className="data-table-scroll analytics-table-scroll">
      <table className="data-table analytics-table" aria-label={label}>
        <thead>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th
                  key={header.id}
                  scope="col"
                  data-align={header.column.columnDef.meta?.align}
                >
                  {flexRender(
                    header.column.columnDef.header,
                    header.getContext(),
                  )}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.length ? (
            table.getRowModel().rows.map((row) => (
              <tr key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    data-align={cell.column.columnDef.meta?.align}
                    data-label={
                      typeof cell.column.columnDef.header === "string"
                        ? cell.column.columnDef.header
                        : ""
                    }
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td className="table-empty" colSpan={columns.length}>
                {t("analytics.empty")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function AnalyticsPagination({
  page,
  hasMore,
  pending,
  onPage,
}: {
  page: number;
  hasMore: boolean;
  pending: boolean;
  onPage: (page: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="analytics-pagination">
      <span aria-live="polite">{t("analytics.page", { page })}</span>
      <div>
        <button
          type="button"
          className="secondary-button compact"
          disabled={page <= 1 || pending}
          onClick={() => onPage(page - 1)}
          data-testid="analytics-previous"
        >
          {t("analytics.previous")}
        </button>
        <button
          type="button"
          className="secondary-button compact"
          disabled={!hasMore || pending || page >= 100000}
          onClick={() => onPage(page + 1)}
          data-testid="analytics-next"
        >
          {t("analytics.next")}
        </button>
      </div>
    </div>
  );
}
