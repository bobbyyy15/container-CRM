/**
 * The container catalog's three lists, and everything that points at each of them.
 *
 * Inquiries and sales reference a catalog entry by id. Inventory stores the entry's
 * *name* as text -- the stock check matches on it -- so a name in use by inventory counts
 * as a reference too. An entry may be deleted only when nothing references it; renaming
 * is not offered, since it would silently unmatch every inventory row using the old name.
 */

export type CatalogKind = 'sizes' | 'conditions' | 'categories';

export type CatalogReference =
  | { kind: 'id'; table: string; column: string; label: string }
  | { kind: 'name'; table: string; column: string; label: string };

export type CatalogConfig = {
  table: 'container_sizes' | 'container_conditions' | 'container_categories';
  label: string;
  references: CatalogReference[];
};

export const CATALOG: Record<CatalogKind, CatalogConfig> = {
  sizes: {
    table: 'container_sizes',
    label: 'size',
    references: [
      { kind: 'id', table: 'inquiries', column: 'container_size_id', label: 'inquiry' },
      { kind: 'id', table: 'inquiries', column: 'alt_container_size_id', label: 'inquiry alternative' },
      { kind: 'id', table: 'sales', column: 'container_size_id', label: 'sale' },
      { kind: 'name', table: 'inventory', column: 'container_size', label: 'inventory record' },
    ],
  },
  conditions: {
    table: 'container_conditions',
    label: 'condition',
    references: [
      { kind: 'id', table: 'inquiries', column: 'container_condition_id', label: 'inquiry' },
      { kind: 'id', table: 'inquiries', column: 'alt_container_condition_id', label: 'inquiry alternative' },
      { kind: 'id', table: 'sales', column: 'container_condition_id', label: 'sale' },
      { kind: 'name', table: 'inventory', column: 'container_condition', label: 'inventory record' },
    ],
  },
  categories: {
    table: 'container_categories',
    label: 'category',
    references: [
      { kind: 'id', table: 'sales', column: 'container_category_id', label: 'sale' },
      { kind: 'name', table: 'inventory', column: 'container_category', label: 'inventory record' },
    ],
  },
};

export const isCatalogKind = (value: string): value is CatalogKind =>
  Object.prototype.hasOwnProperty.call(CATALOG, value);

/** Trims and collapses inner whitespace; null when nothing usable is left. */
export const cleanCatalogName = (value: unknown): string | null => {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ');
  return name.length >= 1 && name.length <= 60 ? name : null;
};

/** "Used by 3 sales and 1 inventory record." -- or null when unused. */
export const describeUsage = (counts: { label: string; count: number }[]): string | null => {
  const used = counts.filter(c => c.count > 0);
  if (used.length === 0) return null;
  const plural = (label: string) => (/[^aeiou]y$/.test(label) ? `${label.slice(0, -1)}ies` : `${label}s`);
  const parts = used.map(c => `${c.count} ${c.count === 1 ? c.label : plural(c.label)}`);
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
  return `Used by ${list}.`;
};
