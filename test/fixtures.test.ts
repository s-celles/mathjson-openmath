// QA-002: the shared corpus of giac-openmath (vendored, pinned at 69bd62b).

import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { toOpenMath } from '../src/index';
import type { OMObject } from '../src/openmath';
import { tableGiacSource } from './helpers/table-giac-source';

const dir = join(import.meta.dir, 'fixtures', 'giac-openmath');
const read = (f: string) => readFileSync(join(dir, f));

interface Case { name: string; om: OMObject & { float?: number }; options?: { exact?: boolean }; giac_source?: string; value?: string; refused?: { path: (string | number)[]; symbol?: string; kind?: string } }
const corpus = JSON.parse(read('openmath-to-giac.json').toString('utf8')) as { table_commit: string; cases: Case[] };

describe('vendored files', () => {
  it('are the pinned upstream files', () => {
    const sha = (f: string) => createHash('sha256').update(read(f)).digest('hex');
    expect(sha('openmath-to-giac.json')).toBe('8c067645dff97633519b4224ef63a28eb4a19536cb8179d15b988c367d24b36a');
    expect(sha('giac-openmath.json')).toBe('6b2b40246c948da67870bc11da95a83bbbb729e7eb282576960418db5ba0f0f4');
    expect(corpus.table_commit).toBe('d7311e73ec014589259d03febc9d152b4b2b5dbd');
  });
});

/** OMF `float` and `decimal` carry the same value. */
const sameOm = (a: unknown, b: unknown): boolean => JSON.stringify(a, (_k, v) => (v && v.kind === 'OMF' && 'float' in v ? { kind: 'OMF', decimal: String(v.float) } : v)) === JSON.stringify(b, (_k, v) => (v && v.kind === 'OMF' && 'float' in v ? { kind: 'OMF', decimal: String(v.float) } : v));

describe('the reference giacSource of the tests agrees with the corpus', () => {
  for (const c of corpus.cases.filter((c) => !c.options?.exact)) {
    it(c.name, () => {
      const om = JSON.parse(JSON.stringify(c.om), (_k, v) => (v && v.kind === 'OMF' && 'float' in v ? { kind: 'OMF', decimal: String(v.float) } : v));
      if (c.refused) expect(() => tableGiacSource(om)).toThrow();
      else expect(() => tableGiacSource(om)).not.toThrow();
    });
  }
});

/** MathJSON inputs for the corpus cases: each must produce the case's `om`. */
const MATHJSON: Record<string, unknown> = {
  'integer': 42,
  'negative integer': -7,
  'big integer as a decimal string': { num: '1267650600228229401496703205376' },
  'float': 0.25,
  'variable': 'x',
  'pi': 'Pi',
  'e': 'ExponentialE',
  'i': 'ImaginaryUnit',
  'infinity': 'PositiveInfinity',
  'rational': ['Rational', 1, 2],
  'complex number': ['Complex', 3, 4],
  'true': 'True',
  'plus': ['Add', 'x', 1],
  'plus n-ary': ['Add', 'x', 'y', 1],
  'minus': ['Subtract', 'x', 1],
  'unary minus': ['Negate', 'x'],
  'times': ['Multiply', 2, 'x'],
  'divide': ['Divide', 'x', 'y'],
  'power': ['Power', 'x', 2],
  'square root': ['Sqrt', 'x'],
  'abs': ['Abs', ['Negate', 3]],
  'gcd': ['GCD', 12, 18],
  'ln': ['Ln', 'x'],
  'log to a base': ['Log', 'x', 2],
  'exp': ['Exp', 'x'],
  'arcsin': ['Arcsin', 'x'],
  'equation': ['Equal', 'x', 1],
  'and': ['And', 'True', 'False'],
  'floor': ['Floor', ['Rational', 3, 2]],
  'max over a set': ['Max', 2, 5],
  'definite integral': ['Integrate', ['Function', ['Power', 'x', 2], 'x'], ['Limits', 'x', 0, 1]],
  'antiderivative at its variable': ['Integrate', ['Power', 'x', 2], 'x'],
  'derivative at its variable': ['D', ['Power', 'x', 2], 'x'],
  'limit from above': ['Limit', ['Function', ['Divide', ['Sin', 'x'], 'x'], 'x'], 0, 1],
  'sum over integers': ['Sum', 'k', ['Limits', 'k', 1, 'n']],
};

describe('MathJSON → OpenMath gives the objects of the corpus', () => {
  const byName = new Map(corpus.cases.map((c) => [c.name, c]));
  it('pairs only existing cases', () => {
    for (const name of Object.keys(MATHJSON)) expect(byName.has(name)).toBe(true);
  });
  for (const [name, mathjson] of Object.entries(MATHJSON)) {
    it(name, () => {
      const r = toOpenMath(mathjson);
      expect('om' in r ? r.om : r).toSatisfy((om: unknown) => sameOm(om, byName.get(name)!.om));
    });
  }
  it('covers most accepted cases of the corpus', () => {
    const accepted = corpus.cases.filter((c) => !c.refused).length;
    expect(Object.keys(MATHJSON).length / accepted).toBeGreaterThan(0.9);
  });
});
