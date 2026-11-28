// QA-001: every mapping and every refusal of MathJSON → OpenMath.

import { describe, expect, it } from 'bun:test';
import { toOpenMath, toOpenMathOrThrow, UnsupportedNodeError } from '../src/index';
import type { OMObject } from '../src/openmath';
import { tableGiacSource } from './helpers/table-giac-source';

const om = (mathjson: unknown, options = {}) => {
  const r = toOpenMath(mathjson, options);
  if ('refused' in r) throw new Error(`refused: ${JSON.stringify(r.refused)}`);
  return r.om;
};
/** The GIAC text the table gives for the produced object: readable, and proves it matches the table. */
const giac = (mathjson: unknown) => tableGiacSource(om(mathjson));
const refused = (mathjson: unknown, options = {}) => {
  const r = toOpenMath(mathjson, options);
  if (!('refused' in r)) throw new Error(`accepted: ${JSON.stringify(r.om)}`);
  return r.refused;
};
const S = (cd: string, name: string): OMObject => ({ kind: 'OMS', cd, name });

describe('CONV-001 encoding', () => {
  it('produces OMA / OMS / OMV / OMI', () => {
    expect(om(['Add', 'x', 1])).toEqual({ kind: 'OMA', applicant: S('arith1', 'plus'), arguments: [{ kind: 'OMV', name: 'x' }, { kind: 'OMI', integer: 1 }] });
  });
  it('binds with OMBIND fns1.lambda', () => {
    expect(om(['D', ['Sin', 'x'], 'x'])).toEqual({
      kind: 'OMA',
      applicant: { kind: 'OMA', applicant: S('calculus1', 'diff'), arguments: [{ kind: 'OMBIND', binder: S('fns1', 'lambda'), variables: [{ kind: 'OMV', name: 'x' }], object: { kind: 'OMA', applicant: S('transc1', 'sin'), arguments: [{ kind: 'OMV', name: 'x' }] } }] },
      arguments: [{ kind: 'OMV', name: 'x' }],
    });
  });
});

describe('CONV-004 numbers', () => {
  it('integers, big ones as decimal strings', () => {
    expect(om(12)).toEqual({ kind: 'OMI', integer: 12 });
    expect(om({ num: '123456789012345678901234567890' })).toEqual({ kind: 'OMI', decimal: '123456789012345678901234567890' });
    expect(om('-42')).toEqual({ kind: 'OMI', integer: -42 });
  });
  it('rationals and complex numbers', () => {
    expect(giac(['Rational', 3, 4])).toBe('(3/4)');
    expect(giac(['Complex', 1, -2])).toBe('((1)+((-2))*i)');
  });
  it('decimals as OMF, refused in exact mode', () => {
    expect(om(0.5)).toEqual({ kind: 'OMF', decimal: '0.5' });
    expect(om({ num: '1.25e-3' })).toEqual({ kind: 'OMF', decimal: '1.25e-3' });
    expect(refused(0.5, { exact: true })[0]!.reason).toContain('exact');
  });
  it('infinities, NaN and repeating decimals', () => {
    expect(giac({ num: '+Infinity' })).toBe('+infinity');
    expect(giac(-Infinity)).toBe('-(+infinity)');
    expect(refused('NaN')[0]!.reason).toContain('NaN');
    expect(refused({ num: '0.(3)' })[0]!.reason).toContain('rational');
  });
});

describe('CONV-005 IN-003 constants and names', () => {
  it('constants', () => {
    expect(['Pi', 'ExponentialE', 'ImaginaryUnit', 'PositiveInfinity', 'True', 'False', 'EulerGamma'].map(giac)).toEqual(['pi', 'e', 'i', '+infinity', 'true', 'false', 'euler_gamma']);
    expect(giac('NegativeInfinity')).toBe('-(+infinity)');
  });
  it('variables, Greek letters by name', () => {
    expect(om('alpha')).toEqual({ kind: 'OMV', name: 'alpha' });
    expect(om('x_1')).toEqual({ kind: 'OMV', name: 'x_1' });
  });
  it('refuses names that are not plain identifiers', () => {
    for (const name of ['α', '_x', 'x y', "x'"]) expect(refused(name)[0]).toMatchObject({ path: [], operator: name });
  });
});

describe('CONV-006 arithmetic and functions', () => {
  const cases: [unknown, string][] = [
    [['Add', 'x', 'y', 1], '(x) + (y) + (1)'],
    [['Subtract', 'x', 1], '(x) - (1)'],
    [['Subtract', 'x'], '-(x)'],
    [['Negate', 'x'], '-(x)'],
    [['Multiply', 2, 'x', 'y'], '(2) * (x) * (y)'],
    [['Divide', 'x', 'y'], '(x) / (y)'],
    [['Power', 'x', 2], '(x) ^ (2)'],
    [['Square', 'x'], '(x) ^ (2)'],
    [['Sqrt', 'x'], 'sqrt(x)'],
    [['Root', 'x', 2], 'sqrt(x)'],
    [['Abs', 'x'], 'abs(x)'],
    [['GCD', 4, 6], 'gcd(4, 6)'],
    [['LCM', 4, 6], 'lcm(4, 6)'],
    [['Factorial', 5], 'factorial(5)'],
    [['Exp', 'x'], 'exp(x)'],
    [['Ln', 'x'], 'ln(x)'],
    [['Log', 'x'], 'logb(x, 10)'],
    [['Log', 'x', 2], 'logb(x, 2)'],
    [['Lb', 'x'], 'logb(x, 2)'],
    [['Sin', 'x'], 'sin(x)'], [['Cos', 'x'], 'cos(x)'], [['Tan', 'x'], 'tan(x)'],
    [['Cot', 'x'], 'cot(x)'], [['Sec', 'x'], 'sec(x)'], [['Csc', 'x'], 'csc(x)'],
    [['Arcsin', 'x'], 'asin(x)'], [['Arccos', 'x'], 'acos(x)'], [['Arctan', 'x'], 'atan(x)'],
    [['Sinh', 'x'], 'sinh(x)'], [['Cosh', 'x'], 'cosh(x)'], [['Tanh', 'x'], 'tanh(x)'],
    [['Arsinh', 'x'], 'asinh(x)'], [['Arcosh', 'x'], 'acosh(x)'], [['Artanh', 'x'], 'atanh(x)'],
    [['Floor', 'x'], 'floor(x)'], [['Ceil', 'x'], 'ceil(x)'], [['Round', 'x'], 'round(x)'], [['Truncate', 'x'], 'trunc(x)'],
    [['Max', 1, 'x', 3], 'max(1, x, 3)'], [['Min', 1, 'x'], 'min(1, x)'],
    [['Real', 'z'], 're(z)'], [['Imaginary', 'z'], 'im(z)'], [['Conjugate', 'z'], 'conj(z)'], [['Arg', 'z'], 'arg(z)'],
    [['Delimiter', ['Add', 'x', 1]], '(x) + (1)'],
  ];
  for (const [mathjson, text] of cases) it(JSON.stringify(mathjson), () => expect(giac(mathjson)).toBe(text));

  it('refuses n-th roots other than the square root (not in the table)', () => {
    expect(refused(['Root', 'x', 3])[0]!.reason).toContain('n-th root');
  });
  it('refuses a wrong number of arguments', () => {
    expect(refused(['Sin', 'x', 'y'])[0]!.reason).toContain('argument');
    expect(refused(['Subtract', 1, 2, 3])[0]!.operator).toBe('Subtract');
  });
});

describe('CONV-007 relations and logic', () => {
  const cases: [unknown, string][] = [
    [['Equal', 'x', 1], '(x) = (1)'], [['NotEqual', 'x', 1], '(x) != (1)'],
    [['Less', 'x', 1], '(x) < (1)'], [['LessEqual', 'x', 1], '(x) <= (1)'],
    [['Greater', 'x', 1], '(x) > (1)'], [['GreaterEqual', 'x', 1], '(x) >= (1)'],
    [['And', 'p', 'q'], '(p) and (q)'], [['Or', 'p', 'q'], '(p) or (q)'], [['Not', 'p'], 'not(p)'], [['Xor', 'p', 'q'], '(p)  xor  (q)'],
  ];
  for (const [mathjson, text] of cases) it(JSON.stringify(mathjson), () => expect(giac(mathjson)).toBe(text));
});

describe('CONV-008 IN-001 calculus, in the forms of Compute Engine 0.55 to 0.169', () => {
  it('derivatives, of order n', () => {
    expect(giac(['D', ['Sin', 'x'], 'x'])).toBe('diff(sin(x), x)');
    expect(giac(['D', ['Power', 'x', 3], 'x', 'x'])).toBe('diff(diff((x) ^ (3), x), x)');
    expect(giac(['D', ['Function', ['Block', ['Sin', 'x']], 'x'], 'x'])).toBe('diff(sin(x), x)');
    expect(giac(['Derivative', ['Function', ['Sin', 't'], 't'], 2])).toBe('diff(diff(sin(t), t), t)');
  });
  it('integrals: indefinite and definite, Limits or Tuple, Function or not', () => {
    expect(giac(['Integrate', ['Power', 'x', 2], 'x'])).toBe('integrate((x) ^ (2), x)');
    expect(giac(['Integrate', ['Function', ['Block', ['Power', 'x', 2]], 'x'], ['Limits', 'x', 'Nothing', 'Nothing']])).toBe('integrate((x) ^ (2), x)');
    expect(giac(['Integrate', ['Function', ['Block', ['Power', 'x', 2]], 'x'], ['Limits', 'x', 0, 1]])).toBe('integrate((x) ^ (2), x, 0, 1)');
    expect(giac(['Integrate', ['Power', 'x', 2], ['Tuple', 'x', 0, 1]])).toBe('integrate((x) ^ (2), x, 0, 1)');
  });
  it('sums and products with bounds, nested', () => {
    expect(giac(['Sum', 'k', ['Limits', 'k', 1, 'n']])).toBe('sum(k, k, 1, n)');
    expect(giac(['Product', 'k', ['Tuple', 'k', 1, 5]])).toBe('product(k, k, 1, 5)');
    expect(giac(['Sum', ['Multiply', 'p', 'q'], ['Limits', 'p', 1, 2], ['Limits', 'q', 1, 3]])).toBe('sum(sum((p) * (q), q, 1, 3), p, 1, 2)');
    expect(refused(['Sum', 'k'])[0]!.reason).toContain('bounds');
  });
  it('limits: two-sided and one-sided, every form of the direction', () => {
    const f = ['Function', ['Divide', 1, 'x'], 'x'];
    expect(giac(['Limit', f, 0])).toBe('limit((1) / (x), x, 0)');
    expect(giac(['Limit', f, 0, 1])).toBe('limit((1) / (x), x, 0, 1)');
    expect(giac(['Limit', f, 0, -1])).toBe('limit((1) / (x), x, 0, -1)');
    expect(giac(['Limit', ['Function', ['Block', ['Divide', 1, 'x']], 'x'], ['Superplus', 0]])).toBe('limit((1) / (x), x, 0, 1)');
    expect(giac(['Limit', f, ['Superminus', 0]])).toBe('limit((1) / (x), x, 0, -1)');
    expect(giac(['Limit', f, ['PseudoInverse', ['Error', "'missing'"]]])).toBe('limit((1) / (x), x, 0, 1)');
    expect(giac(['Limit', f, 'PositiveInfinity'])).toBe('limit((1) / (x), x, +infinity)');
  });
  it('the applied variable is the bound one (CONV-008)', () => {
    expect(refused(['Integrate', ['Function', 'x', 'x'], ['Limits', 'y', 0, 1]])[0]!.reason).toContain('bound variable');
  });
});

describe('CONV-003 IN-002 CONV-009 refusals, with paths', () => {
  it('collects every refused node, with its path', () => {
    const r = refused(['Add', ['Sign', 'x'], ['Multiply', 2, ['List', 1, 2]], 'α']);
    expect(r.map((x) => [x.path, x.operator])).toEqual([[[1], 'Sign'], [[2, 2], 'List'], [[3], 'α']]);
  });
  it('refuses unresolved juxtapositions', () => {
    expect(refused(['InvisibleOperator', 5, 'x'])[0]!.reason).toContain('juxtaposition');
  });
  it('refuses what giac-openmath does not map yet, saying so', () => {
    for (const [mathjson, word] of [[['List', 1], 'list1'], [['Matrix', ['List', ['List', 1]]], 'linalg2'], [['Determinant', 'A'], 'linalg1'], [['Coth', 'x'], 'transc1'], [['Assign', 'a', 3], 'assignment'], [['Sign', 'x'], 'sign'], [['f', 'x'], 'user function']] as [unknown, string][]) {
      expect(refused(mathjson)[0]!.reason).toContain(word);
    }
  });
  it('refuses strings and unknown operators', () => {
    expect(refused("'hello'")[0]!.reason).toContain('string');
    expect(refused(['Frobnicate', 'x'])[0]!.reason).toContain('no OpenMath symbol');
  });
  it('toOpenMathOrThrow throws an UnsupportedNodeError with the path', () => {
    try {
      toOpenMathOrThrow(['Add', 1, ['Sign', 'x']]);
      throw new Error('not thrown');
    } catch (e) {
      expect(e).toBeInstanceOf(UnsupportedNodeError);
      expect((e as UnsupportedNodeError).path).toEqual([2]);
      expect((e as UnsupportedNodeError).operator).toBe('Sign');
    }
  });
  it('accepts the object forms of MathJSON', () => {
    expect(giac({ fn: ['Add', { sym: 'x' }, { num: '2' }] })).toBe('(x) + (2)');
  });
});
