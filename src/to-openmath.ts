// MathJSON → OpenMath (OpenMath 2.0 JSON encoding), with the Content
// Dictionaries of giac-openmath (table d7311e7). A node without a mapping is
// refused with its path and the reason; nothing is guessed.

import { UnsupportedNodeError, type Path, type Refusal } from './errors.js';
import { boundsOf, normalize, operatorOf, unwrapFunction } from './mathjson.js';
import { apply, lambda, omf, omi, oms, omv, type OMObject } from './openmath.js';

export interface ToOpenMathOptions {
  /** Refuse decimals (`OMF`): only exact numbers are accepted. */
  exact?: boolean;
}

export type ToOpenMathResult = { om: OMObject } | { refused: Refusal[] };

/** Variable names giac-wasm/openmath accepts (GIAC identifiers, no unit, no Greek letter). */
const NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

/** Operators applied to their arguments as they are: [symbol, arity]. */
const DIRECT: Record<string, [string, number | 'n']> = {
  Add: ['arith1.plus', 'n'], Multiply: ['arith1.times', 'n'], Divide: ['arith1.divide', 2], Power: ['arith1.power', 2],
  Abs: ['arith1.abs', 1], GCD: ['arith1.gcd', 'n'], Gcd: ['arith1.gcd', 'n'], LCM: ['arith1.lcm', 'n'], Lcm: ['arith1.lcm', 'n'],
  Factorial: ['integer1.factorial', 1],
  Exp: ['transc1.exp', 1], Ln: ['transc1.ln', 1],
  Sin: ['transc1.sin', 1], Cos: ['transc1.cos', 1], Tan: ['transc1.tan', 1], Cot: ['transc1.cot', 1], Sec: ['transc1.sec', 1], Csc: ['transc1.csc', 1],
  Arcsin: ['transc1.arcsin', 1], Arccos: ['transc1.arccos', 1], Arctan: ['transc1.arctan', 1], Arccot: ['transc1.arccot', 1], Arcsec: ['transc1.arcsec', 1], Arccsc: ['transc1.arccsc', 1],
  Sinh: ['transc1.sinh', 1], Cosh: ['transc1.cosh', 1], Tanh: ['transc1.tanh', 1],
  Arsinh: ['transc1.arcsinh', 1], Arcsinh: ['transc1.arcsinh', 1], Arcosh: ['transc1.arccosh', 1], Arccosh: ['transc1.arccosh', 1], Artanh: ['transc1.arctanh', 1], Arctanh: ['transc1.arctanh', 1],
  Equal: ['relation1.eq', 2], NotEqual: ['relation1.neq', 2], Less: ['relation1.lt', 2], LessEqual: ['relation1.leq', 2], Greater: ['relation1.gt', 2], GreaterEqual: ['relation1.geq', 2],
  And: ['logic1.and', 'n'], Or: ['logic1.or', 'n'], Not: ['logic1.not', 1], Xor: ['logic1.xor', 2],
  Floor: ['rounding1.floor', 1], Ceil: ['rounding1.ceiling', 1], Ceiling: ['rounding1.ceiling', 1], Round: ['rounding1.round', 1], Truncate: ['rounding1.trunc', 1],
  Real: ['complex1.real', 1], Re: ['complex1.real', 1], Imaginary: ['complex1.imaginary', 1], Im: ['complex1.imaginary', 1],
  Conjugate: ['complex1.conjugate', 1], Arg: ['complex1.argument', 1], Argument: ['complex1.argument', 1],
};

/** Symbols that are constants. */
const CONSTANTS: Record<string, () => OMObject> = {
  Pi: () => oms('nums1', 'pi'),
  ExponentialE: () => oms('nums1', 'e'),
  ImaginaryUnit: () => oms('nums1', 'i'),
  PositiveInfinity: () => oms('nums1', 'infinity'),
  NegativeInfinity: () => apply('arith1.unary_minus', oms('nums1', 'infinity')),
  EulerGamma: () => oms('nums1', 'gamma'),
  True: () => oms('logic1', 'true'),
  False: () => oms('logic1', 'false'),
};

/** Why some known MathJSON operators are refused (for now). */
const NOT_YET: Record<string, string> = {
  List: 'lists are not in giac-openmath yet (list1)',
  Matrix: 'matrices are not in giac-openmath yet (linalg2)',
  Determinant: 'the determinant is not in giac-openmath yet (linalg1)',
  Transpose: 'the transpose is not in giac-openmath yet (linalg1)',
  Assign: 'an assignment is an action on a session, not a mathematical object: no OpenMath symbol',
  Sign: 'sign has no symbol in arith1 or transc1',
  Binomial: 'the binomial coefficient is not in giac-openmath yet (combinat1.binomial)',
  Coth: 'coth is not in giac-openmath yet (transc1)', Sech: 'sech is not in giac-openmath yet (transc1)', Csch: 'csch is not in giac-openmath yet (transc1)',
  Arcoth: 'arccoth is not in giac-openmath yet (transc1)', Arsech: 'arcsech is not in giac-openmath yet (transc1)', Arcsch: 'arccsch is not in giac-openmath yet (transc1)',
  InvisibleOperator: 'an unresolved juxtaposition: a product and a function call cannot be told apart',
  ComplexInfinity: 'an unsigned infinity has no GIAC counterpart in giac-openmath',
  Nothing: 'an empty expression',
};

/**
 * Called on a refused node; may return an object to use in its place (the
 * GIAC entry puts a placeholder there and writes the node itself).
 */
export type OnRefused = (expr: unknown, path: Path, refusal: Refusal) => OMObject | null;

class Converter {
  readonly refusals: Refusal[] = [];
  constructor(private readonly options: ToOpenMathOptions, private readonly onRefused?: OnRefused) {}

  refuse(expr: unknown, path: Path, reason: string): OMObject | null {
    const refusal = { path, operator: operatorOf(expr), reason };
    const replacement = this.onRefused?.(expr, path, refusal) ?? null;
    if (!replacement) this.refusals.push(refusal);
    return replacement;
  }

  convert(expr: unknown, path: Path): OMObject | null {
    const n = normalize(expr);
    switch (n.type) {
      case 'number': return this.number(expr, n.value, path);
      case 'symbol': return this.symbol(expr, n.name, path);
      case 'string': return this.refuse(expr, path, 'a string has no mathematical meaning here');
      case 'invalid': return this.refuse(expr, path, `not MathJSON: ${n.what}`);
      case 'function': return this.function(expr, n.head, n.args, path);
    }
  }

  private all(args: unknown[], path: Path, from = 1): (OMObject | null)[] {
    return args.map((a, i) => this.convert(a, [...path, i + from]));
  }

  private number(expr: unknown, value: number | string, path: Path): OMObject | null {
    if (typeof value === 'number') {
      if (Number.isNaN(value)) return this.refuse(expr, path, 'NaN has no exact value');
      if (value === Infinity) return oms('nums1', 'infinity');
      if (value === -Infinity) return apply('arith1.unary_minus', oms('nums1', 'infinity'));
      if (Number.isInteger(value)) return Number.isSafeInteger(value) ? omi(value) : this.decimal(expr, String(value), path);
      return this.decimal(expr, String(value), path);
    }
    const s = value.trim();
    if (s === 'NaN') return this.refuse(expr, path, 'NaN has no exact value');
    if (/^\+?Infinity$/.test(s)) return oms('nums1', 'infinity');
    if (s === '-Infinity') return apply('arith1.unary_minus', oms('nums1', 'infinity'));
    if (/^[+-]?\d+n?$/.test(s)) return omi(s.replace(/n$/, '').replace(/^\+/, ''));
    if (/\(\d+\)/.test(s)) return this.refuse(expr, path, 'a repeating decimal: give it as a rational');
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return this.decimal(expr, s, path);
    return this.refuse(expr, path, `not a number: ${s}`);
  }

  private decimal(expr: unknown, text: string, path: Path): OMObject | null {
    if (this.options.exact) return this.refuse(expr, path, 'a decimal is inexact, and exact input was asked');
    return omf(text);
  }

  private symbol(expr: unknown, name: string, path: Path): OMObject | null {
    const constant = CONSTANTS[name];
    if (constant) return constant();
    if (NOT_YET[name]) return this.refuse(expr, path, NOT_YET[name]!);
    if (!NAME.test(name)) return this.refuse(expr, path, `the name ${JSON.stringify(name)} is not a plain identifier ([A-Za-z][A-Za-z0-9_]*)`);
    return omv(name);
  }

  private function(expr: unknown, head: string | null, args: unknown[], path: Path): OMObject | null {
    if (head === null) return this.refuse(expr, path, 'an applied expression (a head that is not an operator name)');
    const arity = (n: number) => args.length === n;
    const direct = DIRECT[head];
    if (direct) {
      const [symbol, want] = direct;
      if (want === 'n' ? args.length < 1 : args.length !== want) return this.refuse(expr, path, `${head} with ${args.length} argument(s)`);
      if (want === 'n' && args.length === 1 && ['Add', 'Multiply', 'And', 'Or'].includes(head)) return this.convert(args[0], [...path, 1]);
      return this.applied(symbol, this.all(args, path));
    }
    switch (head) {
      case 'Subtract':
        if (arity(1)) return this.applied('arith1.unary_minus', this.all(args, path));
        if (arity(2)) return this.applied('arith1.minus', this.all(args, path));
        return this.refuse(expr, path, `Subtract with ${args.length} arguments`);
      case 'Negate':
        return arity(1) ? this.applied('arith1.unary_minus', this.all(args, path)) : this.refuse(expr, path, 'Negate takes one argument');
      case 'Sqrt':
        return arity(1) ? this.applied('arith1.root', [...this.all(args, path), omi(2)]) : this.refuse(expr, path, 'Sqrt takes one argument');
      case 'Root': {
        if (!arity(2)) return this.refuse(expr, path, 'Root takes a radicand and an index');
        const index = normalize(args[1]);
        // giac-openmath maps arith1.root only with the index 2 (sqrt)
        if (index.type === 'number' && Number(index.value) === 2) return this.applied('arith1.root', [this.convert(args[0], [...path, 1]), omi(2)]);
        return this.refuse(expr, path, 'an n-th root other than the square root is not in giac-openmath yet (arith1.root with an index other than 2)');
      }
      case 'Square':
        return arity(1) ? this.applied('arith1.power', [...this.all(args, path), omi(2)]) : this.refuse(expr, path, 'Square takes one argument');
      case 'Log': // base 10 by default (Compute Engine)
        if (arity(1)) return this.applied('transc1.log', [omi(10), this.convert(args[0], [...path, 1])]);
        if (arity(2)) return this.applied('transc1.log', [this.convert(args[1], [...path, 2]), this.convert(args[0], [...path, 1])]);
        return this.refuse(expr, path, 'Log takes a value and an optional base');
      case 'Lg': case 'Log10':
        return arity(1) ? this.applied('transc1.log', [omi(10), this.convert(args[0], [...path, 1])]) : this.refuse(expr, path, `${head} takes one argument`);
      case 'Lb': case 'Log2':
        return arity(1) ? this.applied('transc1.log', [omi(2), this.convert(args[0], [...path, 1])]) : this.refuse(expr, path, `${head} takes one argument`);
      case 'Max': case 'Min':
        if (args.length < 1) return this.refuse(expr, path, `${head} of nothing`);
        return this.applied(head === 'Max' ? 'minmax1.max' : 'minmax1.min', [this.applied('set1.set', this.all(args, path))]);
      case 'Rational':
        return arity(2) ? this.applied('nums1.rational', this.all(args, path)) : this.refuse(expr, path, 'Rational takes a numerator and a denominator');
      case 'Half':
        return arity(1) ? this.applied('arith1.divide', [this.convert(args[0], [...path, 1]), omi(2)]) : this.refuse(expr, path, 'Half takes one argument');
      case 'Complex':
        return arity(2) ? this.applied('complex1.complex_cartesian', this.all(args, path)) : this.refuse(expr, path, 'Complex takes a real and an imaginary part');
      case 'Delimiter': case 'Hold':
        return arity(1) ? this.convert(args[0], [...path, 1]) : this.refuse(expr, path, `${head} of ${args.length} expressions`);
      case 'Sequence':
        return arity(1) ? this.convert(args[0], [...path, 1]) : this.refuse(expr, path, 'a sequence of several expressions');
      case 'D': case 'Derivative': return this.derivative(expr, head, args, path);
      case 'Integrate': return this.integral(expr, args, path);
      case 'Sum': case 'Product': return this.sum(expr, head, args, path);
      case 'Limit': return this.limit(expr, args, path);
    }
    if (NOT_YET[head]) return this.refuse(expr, path, NOT_YET[head]!);
    if (NAME.test(head) && /^[a-z]/.test(head)) {
      return this.refuse(expr, path, `${head}(…): a user function or a command; user function calls are not in giac-openmath yet`);
    }
    return this.refuse(expr, path, `no OpenMath symbol for ${head} in giac-openmath (table d7311e7)`);
  }

  /** `symbol(args)`, or null when an argument was refused. */
  private applied(symbol: string, args: (OMObject | null)[]): OMObject | null {
    return args.every((a): a is OMObject => a !== null) ? apply(symbol, ...args) : null;
  }

  /** The body to bind and its variable: a `Function` of one variable, or an expression in `variable`. */
  private bound(expr: unknown, body: unknown, variable: string | undefined, path: Path): { body: OMObject; variable: string } | null {
    const fn = unwrapFunction(body);
    let inner = body;
    let innerPath = path;
    if (fn) {
      if (fn.variables.length !== 1) { this.refuse(expr, path, 'a function of several variables'); return null; }
      if (variable !== undefined && fn.variables[0] !== variable) { this.refuse(expr, path, `the variable ${variable} is not the bound variable ${fn.variables[0]}`); return null; }
      variable = fn.variables[0];
      inner = fn.body;
      innerPath = [...path, 1];
    }
    if (variable === undefined) { this.refuse(expr, path, 'no variable to bind'); return null; }
    if (!NAME.test(variable)) { this.refuse(expr, path, `the variable ${JSON.stringify(variable)} is not a plain identifier`); return null; }
    const om = this.convert(inner, innerPath);
    return om ? { body: om, variable } : null;
  }

  private derivative(expr: unknown, head: string, args: unknown[], path: Path): OMObject | null {
    if (args.length < 1) return this.refuse(expr, path, `${head} of nothing`);
    let variables = args.slice(1).map(normalize).flatMap((v) => (v.type === 'symbol' ? [v.name] : []));
    if (variables.length !== args.length - 1) {
      // ["Derivative", fn, order]
      const order = normalize(args[1]);
      const fn = unwrapFunction(args[0]);
      if (head === 'Derivative' && args.length === 2 && order.type === 'number' && fn && fn.variables.length === 1) {
        variables = Array(Number(order.value)).fill(fn.variables[0]);
      } else return this.refuse(expr, path, `${head}: the variables of differentiation must be symbols`);
    }
    if (variables.length === 0) {
      const fn = unwrapFunction(args[0]);
      if (!fn || fn.variables.length !== 1) return this.refuse(expr, path, `${head} without a variable`);
      variables = [fn.variables[0]!];
    }
    // d/dv f, applied at v; order n: nested
    const first = this.bound(expr, args[0], variables[0], [...path, 1]);
    if (!first) return null;
    let om: OMObject = apply('calculus1.diff', lambda(first.variable, first.body));
    om = { kind: 'OMA', applicant: om, arguments: [omv(first.variable)] };
    for (const v of variables.slice(1)) {
      if (!NAME.test(v)) return this.refuse(expr, path, `the variable ${JSON.stringify(v)} is not a plain identifier`);
      om = { kind: 'OMA', applicant: apply('calculus1.diff', lambda(v, om)), arguments: [omv(v)] };
    }
    return om;
  }

  private integral(expr: unknown, args: unknown[], path: Path): OMObject | null {
    if (args.length < 1) return this.refuse(expr, path, 'Integrate of nothing');
    const limits = args.slice(1);
    if (limits.length === 0) {
      const b = this.bound(expr, args[0], undefined, [...path, 1]);
      return b ? { kind: 'OMA', applicant: apply('calculus1.int', lambda(b.variable, b.body)), arguments: [omv(b.variable)] } : null;
    }
    // Several limits: the first is the innermost integral
    let body: unknown = args[0];
    let om: OMObject | null = null;
    for (const [i, limit] of limits.entries()) {
      const bounds = boundsOf(limit);
      if (!bounds) return this.refuse(expr, [...path, i + 2], 'bounds of an integral must be a variable or (variable, lower, upper)');
      const b: { body: OMObject; variable: string } | null = om === null
        ? this.bound(expr, body, bounds.variable, [...path, 1])
        : NAME.test(bounds.variable) ? { body: om, variable: bounds.variable } : null;
      if (!b) return om === null ? null : this.refuse(expr, path, `the variable ${JSON.stringify(bounds.variable)} is not a plain identifier`);
      if (bounds.lower === undefined && bounds.upper === undefined) {
        om = { kind: 'OMA', applicant: apply('calculus1.int', lambda(b.variable, b.body)), arguments: [omv(b.variable)] };
      } else if (bounds.lower !== undefined && bounds.upper !== undefined) {
        const lo = this.convert(bounds.lower, [...path, i + 2, 2]);
        const hi = this.convert(bounds.upper, [...path, i + 2, 3]);
        if (!lo || !hi) return null;
        om = apply('calculus1.defint', apply('interval1.interval', lo, hi), lambda(b.variable, b.body));
      } else return this.refuse(expr, [...path, i + 2], 'an integral with only one bound');
      body = undefined;
    }
    return om;
  }

  private sum(expr: unknown, head: string, args: unknown[], path: Path): OMObject | null {
    if (args.length < 2) return this.refuse(expr, path, `${head} without bounds: no OpenMath symbol for an unbounded ${head.toLowerCase()}`);
    const symbol = head === 'Sum' ? 'arith1.sum' : 'arith1.product';
    let om: OMObject | null = null;
    // The last bounds are the innermost: build from the inside out
    const limits = args.slice(1);
    for (let i = limits.length - 1; i >= 0; i--) {
      const bounds = boundsOf(limits[i]);
      const lpath = [...path, i + 2];
      if (!bounds || bounds.lower === undefined || bounds.upper === undefined) return this.refuse(expr, lpath, `${head} needs (variable, lower, upper) bounds`);
      const b: { body: OMObject; variable: string } | null = om === null
        ? this.bound(expr, args[0], bounds.variable, [...path, 1])
        : NAME.test(bounds.variable) ? { body: om, variable: bounds.variable } : null;
      if (!b) return null;
      const lo = this.convert(bounds.lower, [...lpath, 2]);
      const hi = this.convert(bounds.upper, [...lpath, 3]);
      if (!lo || !hi) return null;
      om = apply(symbol, apply('interval1.integer_interval', lo, hi), lambda(b.variable, b.body));
    }
    return om;
  }

  private limit(expr: unknown, args: unknown[], path: Path): OMObject | null {
    if (args.length < 2) return this.refuse(expr, path, 'Limit needs a function and a point');
    let point = args[1];
    let direction: unknown = args[2];
    // Older forms: the direction as ["Superplus", p] / ["Superminus", p] / ["PseudoInverse", p]
    const p = normalize(point);
    if (direction === undefined && p.type === 'function' && p.args.length === 1) {
      if (p.head === 'Superplus' || p.head === 'PseudoInverse') { direction = 1; point = p.args[0]; }
      else if (p.head === 'Superminus') { direction = -1; point = p.args[0]; }
      const q = normalize(point);
      if (q.type === 'function' && q.head === 'Error') point = 0;
    }
    const fn = unwrapFunction(args[0]);
    if (!fn) return this.refuse(expr, path, 'Limit of an expression that is not a function of one variable');
    const b = this.bound(expr, args[0], undefined, [...path, 1]);
    const at = this.convert(point, [...path, 2]);
    if (!b || !at) return null;
    const d = direction === undefined ? 0 : Number(normalize(direction).type === 'number' ? (normalize(direction) as { value: number | string }).value : NaN);
    const side = d === 1 ? 'above' : d === -1 ? 'below' : d === 0 ? 'both_sides' : null;
    if (!side) return this.refuse(expr, [...path, 3], 'the direction of a limit is 1, -1 or absent');
    return apply('limit1.limit', at, oms('limit1', side), lambda(b.variable, b.body));
  }
}

/** MathJSON → OpenMath, or every refused node with its path and reason. */
export function toOpenMath(expr: unknown, options: ToOpenMathOptions = {}): ToOpenMathResult {
  const c = new Converter(options);
  const om = c.convert(expr, []);
  return om && c.refusals.length === 0 ? { om } : { refused: c.refusals };
}

/** As toOpenMath, but throws an UnsupportedNodeError instead of returning refusals. */
export function toOpenMathOrThrow(expr: unknown, options: ToOpenMathOptions = {}): OMObject {
  const r = toOpenMath(expr, options);
  if ('refused' in r) throw new UnsupportedNodeError(r.refused);
  return r.om;
}

/** For the GIAC entry: conversion where refused nodes may be replaced. */
export function convertWith(expr: unknown, options: ToOpenMathOptions, onRefused: OnRefused): ToOpenMathResult {
  const c = new Converter(options, onRefused);
  const om = c.convert(expr, []);
  return om && c.refusals.length === 0 ? { om } : { refused: c.refusals };
}
