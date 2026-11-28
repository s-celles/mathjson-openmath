// MathJSON as written by MathLive and the CortexJS Compute Engine, brought to
// one shape. MathJSON allows several forms for the same node: a number is a
// JSON number or `{ num: "…" }`, a symbol a string or `{ sym }`, a function an
// array or `{ fn: [...] }`, a string `"'text'"` or `{ str }`.

export type MathJsonNode =
  | { type: 'number'; value: number | string }
  | { type: 'symbol'; name: string }
  | { type: 'string'; value: string }
  | { type: 'function'; head: string | null; args: unknown[] }
  | { type: 'invalid'; what: string };

/** The node's shape; `args` stay raw MathJSON, normalised when visited. */
export function normalize(expr: unknown): MathJsonNode {
  if (typeof expr === 'number') return { type: 'number', value: expr };
  if (typeof expr === 'string') {
    if (expr.length >= 2 && expr.startsWith("'") && expr.endsWith("'")) return { type: 'string', value: expr.slice(1, -1) };
    if (/^[+-]?(\d|\.\d)/.test(expr) || expr === 'NaN' || /^[+-]Infinity$/.test(expr)) return { type: 'number', value: expr };
    return { type: 'symbol', name: expr };
  }
  if (Array.isArray(expr)) {
    if (expr.length === 0) return { type: 'invalid', what: 'an empty array' };
    const [head, ...args] = expr;
    return { type: 'function', head: typeof head === 'string' ? head : null, args };
  }
  if (expr && typeof expr === 'object') {
    const o = expr as Record<string, unknown>;
    if (typeof o.num === 'string' || typeof o.num === 'number') return { type: 'number', value: o.num };
    if (typeof o.sym === 'string') return { type: 'symbol', name: o.sym };
    if (typeof o.str === 'string') return { type: 'string', value: o.str };
    if (Array.isArray(o.fn)) return normalize(o.fn);
  }
  return { type: 'invalid', what: expr === null ? 'null' : typeof expr };
}

/** The operator of a node, for messages: the head, the symbol or the kind. */
export function operatorOf(expr: unknown): string {
  const n = normalize(expr);
  switch (n.type) {
    case 'function': return n.head ?? '(applied expression)';
    case 'symbol': return n.name;
    case 'number': return String(n.value);
    case 'string': return 'string';
    default: return n.what;
  }
}

/** The body of `["Function", body, ...vars]` (with or without `Block`), or null. */
export function unwrapFunction(expr: unknown): { body: unknown; variables: string[] } | null {
  const n = normalize(expr);
  if (n.type !== 'function' || n.head !== 'Function' || n.args.length < 1) return null;
  let body = n.args[0];
  const b = normalize(body);
  if (b.type === 'function' && b.head === 'Block' && b.args.length === 1) body = b.args[0];
  const variables = n.args.slice(1).map(normalize).flatMap((v) => (v.type === 'symbol' ? [v.name] : []));
  return variables.length === n.args.length - 1 ? { body, variables } : null;
}

/** `["Limits" | "Tuple" | "Triple", var, lo, hi]`, or a bare variable. */
export function boundsOf(expr: unknown): { variable: string; lower: unknown; upper: unknown } | null {
  const n = normalize(expr);
  if (n.type === 'symbol') return { variable: n.name, lower: undefined, upper: undefined };
  if (n.type !== 'function' || !['Limits', 'Tuple', 'Triple', 'Hold'].includes(n.head ?? '')) return null;
  if (n.head === 'Hold') return n.args.length === 1 ? boundsOf(n.args[0]) : null;
  const v = normalize(n.args[0]);
  if (v.type !== 'symbol') return null;
  const present = (x: unknown) => (x === undefined || isNothing(x) ? undefined : x);
  return { variable: v.name, lower: present(n.args[1]), upper: present(n.args[2]) };
}

export function isNothing(expr: unknown): boolean {
  const n = normalize(expr);
  return n.type === 'symbol' && n.name === 'Nothing';
}
