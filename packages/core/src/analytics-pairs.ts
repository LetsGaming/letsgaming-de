/**
 * Path grouping for the dashboard's page lists: a path belongs to the group of its
 * first segment. Grouping happens on read, so stored paths stay as they are.
 */

import type { AnalyticsRow } from "./api.js";

/**
 * The group a stored path belongs to: its first segment.
 *
 * `/docs/api/auth` and `/docs/intro` are both `/docs`; `/` and `/work` are their
 * own groups. Grouped on read, so full paths stay stored and the rule can change
 * without rewriting history. A single rule on purpose: there is nothing to
 * configure until a second site shape needs a different one.
 */
export function pathGroup(path: string): string {
  const segment = path.split("/")[1];
  return segment ? `/${segment}` : "/";
}

export interface GroupedRow extends AnalyticsRow {
  /** The stored paths summed into this row; present only when there are several or the row is a prefix. */
  children?: AnalyticsRow[];
}

/**
 * Collapse path rows into groups, largest first, each carrying its members.
 *
 * A group whose only member is the group path itself (`/work`) has no children:
 * there is nothing to expand. `/docs` the page and `/docs/intro` do group, and the
 * page shows up among the children like any other member.
 */
export function groupPaths(rows: readonly AnalyticsRow[]): GroupedRow[] {
  const groups = new Map<string, AnalyticsRow[]>();
  for (const row of rows) {
    const g = pathGroup(row.key);
    const list = groups.get(g);
    if (list) list.push(row);
    else groups.set(g, [row]);
  }
  return [...groups.entries()]
    .map(([key, members]): GroupedRow => {
      const count = members.reduce((s, m) => s + m.count, 0);
      const single = members.length === 1 && members[0]!.key === key;
      return single
        ? { key, count }
        : { key, count, children: [...members].sort((a, b) => b.count - a.count) };
    })
    .sort((a, b) => b.count - a.count);
}
