// GIAC-001…006, QA-003: LaTeX (as MathLive gives it) → MathJSON (Compute
// Engine 0.169.2, as CAScad parses math fields) → toGiac → the real GIAC
// (giac-wasm 200.100.0). The OpenMath parts go through the table-driven
// giacSource of the tests until a giac-wasm release ships giac-wasm/openmath.

import { beforeAll, describe, expect, it } from 'bun:test';
import { ComputeEngine } from '@cortex-js/compute-engine';
import { loadGiac, type Giac } from 'giac-wasm';
import { toGiac, toGiacOrThrow, UnsupportedNodeError, type GiacInput } from '../src/giac/index';
import { tableGiacSource } from './helpers/table-giac-source';

const ce = new ComputeEngine();
const L = String.raw;
const parse = (latex: string) => ce.parse(latex).json;
const input = (mathjson: unknown): GiacInput => toGiacOrThrow(mathjson, { giacSource: tableGiacSource });
const noSpace = (s: string) => s.replace(/\s+/g, '');

let giac: Giac;
beforeAll(async () => { giac = await loadGiac({ timeout: 30 }); });
const evaluate = (mathjson: unknown) => noSpace(giac.eval(input(mathjson).source));

describe('QA-003 math typed in CAScad and PWO, evaluated by GIAC', () => {
  const cases: [string, string][] = [
    [L`\frac{d}{dx}\sin(x)`, 'cos(x)'],
    [L`\int_0^1 x^2\,dx`, '1/3'],
    [L`\int x^2\,dx`, 'x^3/3'],
    [L`\lim_{x\to 0} \frac{\sin(x)}{x}`, '1'],
    [L`\lim_{x\to 0^+}\frac{1}{x}`, '+infinity'],
    [L`\lim_{x\to 0^-}\frac{1}{x}`, '-infinity'],
    [L`\sum_{k=1}^{10} k`, '55'],
    [L`\prod_{k=1}^{5} k`, '120'],
    [L`\frac{x^2-1}{x-1}`, '(x^2-1)/(x-1)'],
    [L`\sqrt{16}`, '4'],
    [L`|{-3}|`, '3'],
    [L`\ln(e)`, '1'],
    [L`\gcd(12, 18)`, '6'],
    [L`\lfloor 3.7 \rfloor`, '3'],
    [L`\max(2, 5, 3)`, '5'],
    [L`2^{100}`, '1267650600228229401496703205376'],
    // through the marked fallback
    [L`\operatorname{factor}\left(x^4-1\right)`, '(x-1)*(x+1)*(x^2+1)'],
    [L`\operatorname{expand}\left((x+1)^2\right)`, 'x^2+2*x+1'],
    [L`\operatorname{solve}\left(x^2-4=0,x\right)`, 'list[-2,2]'],
    [L`\det\begin{pmatrix}1&2\\3&4\end{pmatrix}`, '-2'],
    [L`[1,2,3]`, '[1,2,3]'],
    [L`\binom{5}{2}`, '10'],
    // surd: the real n-th root, exact (GIAC keeps 8^(1/3); simplify gives 2)
    [L`\sqrt[3]{8}`, '8^(1/3)'],
    [L`\sqrt[3]{-8}`, '-8^(1/3)'],
    [L`\operatorname{sign}(-5)`, '-1'],
  ];
  for (const [latex, value] of cases) it(latex, () => expect(evaluate(parse(latex))).toBe(noSpace(value)));
});

describe('GIAC-001 GIAC-002 the OpenMath route and the fallback, marked', () => {
  it('an expression the table maps goes through OpenMath only', () => {
    const r = input(parse(L`\frac{d}{dx}\sin(x)`));
    expect(r.om).toBeDefined();
    expect(r.fallback).toEqual([]);
  });
  it('a construct outside the table is written by the fallback, with its path and reason', () => {
    const r = input(parse(L`\operatorname{factor}\left(x^4-1\right)`));
    expect(r.om).toBeUndefined();
    expect(r.fallback).toEqual([{ path: [], operator: 'factor', reason: expect.stringContaining('user function') }]);
  });
  it('OpenMath parts inside a fallback node still go through OpenMath', () => {
    const r = input(['Add', 1, ['Sign', ['Sin', 'x']]]);
    expect(r.source).toBe('id((1) + ((sign(sin(x)))))');
    expect(r.fallback.map((f) => [f.path, f.operator])).toEqual([[[2], 'Sign']]);
  });
  it('lists and matrices', () => {
    expect(input(parse(L`\begin{pmatrix}1&2\\3&4\end{pmatrix}`)).source).toBe('id([[1, 2], [3, 4]])');
  });
});

describe('GIAC-004 definitions', () => {
  it('a variable: a := id(value)', () => {
    const r = input(parse(L`a:=3`));
    expect(r.source).toBe('a := id(3)');
    expect(r.fallback[0]).toMatchObject({ path: [], operator: 'Assign' });
    giac.eval('purge(a)');
    giac.eval(r.source);
    expect(giac.eval('a+1')).toBe('4');
  });
  it('a function: f := unapply(body, x)', () => {
    const r = input(parse(L`f(x):=x^2`));
    expect(r.source).toBe('f := unapply((x) ^ (2), x)');
    giac.eval('purge(f)');
    giac.eval(r.source);
    expect(evaluate(parse(L`f(3)`))).toBe('9');
  });
});

describe('GIAC-005 an equation never becomes an assignment', () => {
  it('a top-level equation is wrapped in id(…)', () => {
    giac.eval('purge(x)');
    const r = input(parse(L`x=2`));
    expect(r.source).toBe('id((x) = (2))');
    expect(noSpace(giac.eval(r.source))).toBe('x=2');
    expect(giac.eval('x')).toBe('x');
  });
});

describe('refusals', () => {
  it('refuses what neither OpenMath nor the fallback can write', () => {
    const r = toGiac(['InvisibleOperator', 5, 'x'], { giacSource: tableGiacSource });
    expect('refused' in r && r.refused[0]!.reason).toContain('juxtaposition');
  });
  it('reports a refusal of giacSource', () => {
    // i is GIAC's imaginary unit: giac-wasm/openmath refuses it as a variable
    const r = toGiac(['Sum', 'i', ['Limits', 'i', 1, 'n']], { giacSource: tableGiacSource });
    expect('refused' in r && r.refused[0]!.reason).toContain('giacSource');
  });
  it('toGiacOrThrow throws an UnsupportedNodeError', () => {
    expect(() => input(['InvisibleOperator', 5, 'x'])).toThrow(UnsupportedNodeError);
  });
});
