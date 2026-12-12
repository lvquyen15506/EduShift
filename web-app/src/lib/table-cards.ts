type LabelledColumn = {
  title?: unknown;
  onCell?: (...args: never[]) => object;
};

/**
 * Tags every cell with its column title, so on phones (see .table-cards in polish.css) each row
 * becomes a card of "label: value" lines instead of a table cut off at the screen edge.
 */
export function labelledColumns<C extends LabelledColumn>(columns: C[]): C[] {
  return columns.map((column) => {
    const label = typeof column.title === 'string' ? column.title : '';
    const original = column.onCell as ((...args: unknown[]) => object) | undefined;
    return {
      ...column,
      onCell: (...args: unknown[]) => ({ ...(original?.(...args) ?? {}), 'data-label': label }),
    };
  });
}
