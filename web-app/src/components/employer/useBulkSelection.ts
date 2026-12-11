'use client';

import { useState } from 'react';

export type BulkSelection = {
  /** Selected ids in the order they are shown. */
  selected: string[];
  eligibleCount: number;
  limit: number;
  allSelected: boolean;
  isSelected: (id: string) => boolean;
  /** False when the limit is reached and `id` is not selected yet. */
  canToggle: (id: string) => boolean;
  toggle: (id: string) => void;
  /** Selects the first `limit` rows, or clears when they are all selected. */
  toggleAll: () => void;
  remove: (ids: string[]) => void;
  clear: () => void;
};

/**
 * Selection over the rows on screen that can be acted on. An id that leaves `eligibleIds`
 * is forgotten, so a row never comes back already selected.
 */
export function useBulkSelection(eligibleIds: string[], limit: number): BulkSelection {
  const [picked, setPicked] = useState<string[]>([]);
  const pickedSet = new Set(picked);
  const selected = eligibleIds.filter((id) => pickedSet.has(id));
  if (selected.length !== picked.length) setPicked(selected);

  const allSelected = selected.length > 0 && selected.length === Math.min(eligibleIds.length, limit);
  const isSelected = (id: string) => pickedSet.has(id);
  const canToggle = (id: string) => selected.length < limit || isSelected(id);
  const remove = (ids: string[]) => setPicked((current) => current.filter((id) => !ids.includes(id)));

  return {
    selected,
    eligibleCount: eligibleIds.length,
    limit,
    allSelected,
    isSelected,
    canToggle,
    toggle: (id) => {
      if (isSelected(id)) remove([id]);
      else if (canToggle(id)) setPicked([...selected, id]);
    },
    toggleAll: () => setPicked(allSelected ? [] : eligibleIds.slice(0, limit)),
    remove,
    clear: () => setPicked([]),
  };
}
