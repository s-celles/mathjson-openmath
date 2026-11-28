// mathjson-openmath/giac: MathJSON → GIAC input. What giac-openmath maps goes
// through OpenMath and the `giacSource` of giac-wasm/openmath (given by the
// application: no runtime dependency); what it does not map yet goes through a
// marked direct fallback, listed in the result.

import { UnsupportedNodeError, type Path, type Refusal } from '../errors.js';
import { normalize, operatorOf, unwrapFunction } from '../mathjson.js';
import { omv, type OMObject } from '../openmath.js';
import { convertWith, type ToOpenMathOptions } from '../to-openmath.js';

/** giac-wasm/openmath's `giacSource`: OpenMath → GIAC source text. */
export type GiacSource = (om: OMObject) => string;

export interface ToGiacOptions extends ToOpenMathOptions {
  giacSource: GiacSource;
}

export interface GiacInput {
  /** GIAC input, ready for `eval` (an equation stays an equation: see `id`). */
  source: string;
  /** The whole expression as OpenMath, when no fallback was needed (for `evalOpenMath`). */
  om?: OMObject;
  /** Every node written by the direct fallback, with the reason it is not in OpenMath. */
  fallback: Refusal[];
}

export type ToGiacResult = GiacInput | { refused: Refusal[] };

/** GIAC names of the MathJSON operators the fallback writes as calls. */
const CALLS: Record<string, string> = {
  Determinant: 'det', Transpose: 'tran', Sign: 'sign', Binomial: 'comb',
  Coth: 'coth', Sech: 'sech', Csch: 'csch', Arcoth: 'acoth', Arsech: 'asech', Arcsch: 'acsch',
  Simplify: 'simplify', Expand: 'expand', Factor: 'factor', Solve: 'solve', Series: 'series', N: 'evalf',
};

/** A GIAC identifier that cannot clash with what users type. */
const hole = (n: number) => `mjomhole${n}x`;
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_]*$/;

class Writer {
  readonly refusals: Refusal[] = [];
  readonly fallback: Refusal[] = [];
  private holes = 0;
  constructor(private readonly options: ToGiacOptions) {}

  /** GIAC text of `expr` (at `path` in the whole expression), or null if refused. */
  text(expr: unknown, path: Path): { text: string; om?: OMObject } | null {
    const written = new Map<string, string>();
    const result = convertWith(expr, this.options, (node, rel, refusal) => {
      const text = this.fallbackText(node, [...path, ...rel], refusal);
      if (text === null) return null;
      const name = hole(this.holes++);
      written.set(name, text);
      return omv(name);
    });
    if ('refused' in result) {
      this.refusals.push(...result.refused.map((r) => ({ ...r, path: [...path, ...r.path] })));
      return null;
    }
    const om = result.om;
    if (om.kind === 'OMV' && written.has(om.name)) return { text: written.get(om.name)! };
    let source: string;
    try {
      source = this.options.giacSource(om);
    } catch (err) {
      this.refusals.push({ path, operator: operatorOf(expr), reason: `giacSource refused it: ${(err as Error).message}` });
      return null;
    }
    for (const [name, text] of written) source = source.replace(new RegExp(`\\b${name}\\b`, 'g'), `(${text})`);
    return written.size === 0 ? { text: source, om } : { text: source };
  }

  private args(args: unknown[], path: Path): string[] | null {
    const out: string[] = [];
    for (const [i, a] of args.entries()) {
      const t = this.text(a, [...path, i + 1]);
      if (!t) return null;
      out.push(t.text);
    }
    return out;
  }

  /** The direct fallback for a node OpenMath refused, or null if it has none. */
  private fallbackText(expr: unknown, path: Path, refusal: Refusal): string | null {
    const n = normalize(expr);
    if (n.type !== 'function' || n.head === null) return null;
    const mark = () => this.fallback.push({ path, operator: n.head!, reason: refusal.reason });
    if (n.head === 'List') {
      const a = this.args(n.args, path);
      if (!a) return null;
      mark();
      return `[${a.join(', ')}]`;
    }
    if (n.head === 'Root' && n.args.length === 2) {
      const a = this.args(n.args, path);
      if (!a) return null;
      mark();
      return `surd(${a[0]}, ${a[1]})`; // the real n-th root (surd(-8, 3) = -2)
    }
    if (n.head === 'Matrix') {
      if (n.args.length < 1) return null;
      const rows = this.text(n.args[0], [...path, 1]); // a List of Lists
      if (!rows) return null;
      mark();
      return rows.text;
    }
    const name = CALLS[n.head] ?? (IDENTIFIER.test(n.head) && /^[a-z]/.test(n.head) ? n.head : null);
    if (!name) return null;
    const a = this.args(n.args, path);
    if (!a) return null;
    mark();
    return `${name}(${a.join(', ')})`;
  }
}

/**
 * MathJSON → GIAC input: through OpenMath where giac-openmath maps it, through
 * the marked direct fallback otherwise. Definitions (`Assign`) become GIAC
 * assignments.
 */
export function toGiac(expr: unknown, options: ToGiacOptions): ToGiacResult {
  const w = new Writer(options);
  const n = normalize(expr);
  if (n.type === 'function' && n.head === 'Assign' && n.args.length === 2) {
    const source = assignment(w, n.args[0], n.args[1]);
    if (source === null) return { refused: w.refusals.length ? w.refusals : [{ path: [], operator: 'Assign', reason: 'not a variable or function definition' }] };
    w.fallback.unshift({ path: [], operator: 'Assign', reason: 'a definition is an action on a session: written as a GIAC assignment' });
    return { source, fallback: w.fallback };
  }
  const t = w.text(expr, []);
  if (!t) return { refused: w.refusals };
  // id(…): the whole input is an argument, so a top-level `=` stays an equation
  return { source: `id(${t.text})`, ...(t.om ? { om: t.om } : {}), fallback: w.fallback };
}

/** `a := id(value)`, or `f := unapply(body, x, …)` for a function definition. */
function assignment(w: Writer, target: unknown, value: unknown): string | null {
  const t = normalize(target);
  const fn = unwrapFunction(value);
  // f(x) := body, written ["Assign", ["f", "x"], body]
  if (t.type === 'function' && t.head && IDENTIFIER.test(t.head)) {
    const vars = t.args.map(normalize);
    if (!vars.every((v) => v.type === 'symbol' && IDENTIFIER.test(v.name))) return null;
    const body = w.text(value, [2]);
    return body ? `${t.head} := unapply(${body.text}, ${vars.map((v) => (v as { name: string }).name).join(', ')})` : null;
  }
  if (t.type !== 'symbol' || !IDENTIFIER.test(t.name)) return null;
  if (fn) {
    if (!fn.variables.every((v) => IDENTIFIER.test(v))) return null;
    const body = w.text(fn.body, [2, 1]);
    return body ? `${t.name} := unapply(${body.text}, ${fn.variables.join(', ')})` : null;
  }
  const v = w.text(value, [2]);
  return v ? `${t.name} := id(${v.text})` : null;
}

/** As toGiac, but throws an UnsupportedNodeError instead of returning refusals. */
export function toGiacOrThrow(expr: unknown, options: ToGiacOptions): GiacInput {
  const r = toGiac(expr, options);
  if ('refused' in r) throw new UnsupportedNodeError(r.refused);
  return r;
}

export { UnsupportedNodeError, type Path, type Refusal } from '../errors.js';
