// Implements: FR-INV-08 | Screen: S-27 | Doc: docs/plans/2026-12-30-part10d-stock-places.md §3, §4
// Places inside places: rooms, vaults, drawers, dabbas, pouches. Pure rules, no database.

export interface KindInfo {
  label: string;
  movable: boolean; // carries its contents with it
  prefix: string;
  pad?: number;
  /** Numbered inside its parent, as TJ1-D2 */
  nested?: boolean;
}

export const KINDS = {
  KAMRA: { label: 'Room', movable: false, prefix: 'R' },
  TIJORI: { label: 'Tijori (vault)', movable: false, prefix: 'TJ' },
  ALMARI: { label: 'Almari', movable: false, prefix: 'AL' },
  DARAJ: { label: 'Daraj (drawer)', movable: false, prefix: 'D', nested: true },
  KHANA: { label: 'Khana (shelf)', movable: false, prefix: 'K', nested: true },
  COUNTER: { label: 'Counter', movable: false, prefix: 'C' },
  SHOWCASE: { label: 'Showcase', movable: false, prefix: 'SC' },
  DABBA: { label: 'Dabba', movable: true, prefix: 'D-', pad: 3 },
  TRAY: { label: 'Tray', movable: true, prefix: 'T' },
  THAILI: { label: 'Thaili', movable: true, prefix: 'TH-', pad: 3 },
  PUDIYA: { label: 'Pudiya', movable: true, prefix: 'P-', pad: 3 },
  STAND: { label: 'Stand', movable: true, prefix: 'ST' },
  BASKET: { label: 'Shown basket', movable: true, prefix: 'BSK' },
  OTHER: { label: 'Other place', movable: false, prefix: 'X' },
} satisfies Record<string, KindInfo>;

export type PlaceKind = keyof typeof KINDS;
export const kindOf = (k: string): KindInfo => KINDS[k as PlaceKind] ?? KINDS.OTHER;

export interface Node {
  id: string;
  name: string;
  parentId: string | null;
}

export type Tree<T extends Node> = Map<string, T>;
export const treeOf = <T extends Node>(places: T[]): Tree<T> => new Map(places.map((p) => [p.id, p]));

/** The place and everything it is inside, outermost first. */
export function chain<T extends Node>(tree: Tree<T>, id: string | null | undefined): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  let at = id ? tree.get(id) : undefined;
  while (at && !seen.has(at.id)) {
    seen.add(at.id);
    out.unshift(at);
    at = at.parentId ? tree.get(at.parentId) : undefined;
  }
  return out;
}

export const address = <T extends Node>(tree: Tree<T>, id: string | null | undefined) =>
  chain(tree, id)
    .map((p) => p.name)
    .join(' › ');

/** This place and everything inside it. */
export function within<T extends Node>(tree: Tree<T>, id: string): string[] {
  return [...tree.values()].filter((p) => chain(tree, p.id).some((c) => c.id === id)).map((p) => p.id);
}

/** A box cannot go into itself or into something it holds. */
export const canGoInside = <T extends Node>(tree: Tree<T>, moving: string, target: string | null) =>
  target === null || !chain(tree, target).some((p) => p.id === moving);

export type Goods = 'STOCK' | 'GIRVI';

/** The nearest place that says what it is for decides. */
export function purposeAllows(tree: Tree<Node & { purpose: string }>, id: string, goods: Goods) {
  const rule = [...chain(tree, id)].reverse().find((p) => p.purpose !== 'BOTH');
  return !rule || rule.purpose === goods;
}

export function holdsMetalOf(tree: Tree<Node & { holdsMetal: string | null }>, id: string) {
  return [...chain(tree, id)].reverse().find((p) => p.holdsMetal)?.holdsMetal ?? null;
}

/** What a closed dabba should weigh: itself, the boxes and pouches inside it, and the pieces. */
export function shouldWeigh(
  tree: Tree<Node & { kind: string; emptyWeightMg: number }>,
  id: string,
  pieces: Array<{ placeId: string | null; grossWeightMg: number }>,
) {
  const inside = new Set(within(tree, id));
  const boxes = [...inside].reduce((n, at) => (at === id || kindOf(tree.get(at)!.kind).movable ? n + tree.get(at)!.emptyWeightMg : n), 0);
  return boxes + pieces.reduce((n, p) => (p.placeId && inside.has(p.placeId) ? n + p.grossWeightMg : n), 0);
}

/** The code for the n-th place of a kind, inside its parent where that is how shops say it. */
export function codeFor(kind: PlaceKind, n: number, parentCode: string | null) {
  const info: KindInfo = KINDS[kind];
  const number = info.pad ? String(n).padStart(info.pad, '0') : String(n);
  return info.nested && parentCode ? `${parentCode}-${info.prefix}${number}` : `${info.prefix}${number}`;
}
