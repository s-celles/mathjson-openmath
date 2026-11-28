// A reference `giacSource` for the tests, driven only by the giac-openmath
// table (docs/format.md of giac-openmath): it stands in for the one of
// giac-wasm/openmath until a giac-wasm release ships it, and checks that every
// object this library produces matches a pattern of the table. It is tested
// against the shared corpus (test/fixtures.test.ts).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { OMObject } from '../../src/openmath';

type Pattern = string | number | Pattern[];
interface Entry { giac: Pattern[]; om: Pattern; input?: 'call' | 'infix' | 'prefix'; direction?: string }
interface Leaf { giac: string; om: string; direction?: string }
interface Table { leaf: Leaf[]; map: Entry[]; refused: { giac?: string; om?: string; reason: string }[] }

const table = JSON.parse(readFileSync(join(import.meta.dir, '..', 'fixtures', 'giac-openmath', 'giac-openmath.json'), 'utf8')) as Table;
const fromOm = (d?: string) => d === undefined || d === 'both' || d === 'from_openmath';
const entries = table.map.filter((e) => fromOm(e.direction));
const leaves = table.leaf.filter((l) => fromOm(l.direction));
const GIAC_CONSTANTS = new Set(['e', 'i', 'I', 'pi', 'D', 'infinity', 'undef', 'euler_gamma', 'true', 'false']);

export class TableRefusal extends Error {}

type Bindings = Map<string, OMObject | OMObject[]>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function bind(b: Bindings, key: string, value: OMObject | OMObject[]): boolean {
  const old = b.get(key);
  if (old === undefined) { b.set(key, value); return true; }
  return same(old, value);
}

function matchArgs(patterns: Pattern[], args: OMObject[], b: Bindings): boolean {
  if (patterns[patterns.length - 1] === '#*') {
    if (args.length < patterns.length - 1) return false;
    return patterns.slice(0, -1).every((p, i) => match(p, args[i]!, b)) && bind(b, '#*', args.slice(patterns.length - 1));
  }
  return patterns.length === args.length && patterns.every((p, i) => match(p, args[i]!, b));
}

function match(p: Pattern, o: OMObject, b: Bindings): boolean {
  if (typeof p === 'number') return o.kind === 'OMI' && ('integer' in o ? o.integer === p : o.decimal === String(p));
  if (typeof p === 'string') {
    if (p.startsWith('#')) return bind(b, p, o);
    const [cd, name] = p.split('.');
    return o.kind === 'OMS' && o.cd === cd && o.name === name;
  }
  const [head, ...rest] = p;
  if (head === 'apply') return o.kind === 'OMA' && match(rest[0]!, o.applicant, b) && matchArgs(rest.slice(1), o.arguments, b);
  if (head === 'bind') {
    const [binder, vars, body] = rest as [Pattern, Pattern[], Pattern];
    return o.kind === 'OMBIND' && match(binder, o.binder, b) && vars.length === o.variables.length
      && vars.every((v, i) => match(v, o.variables[i]!, b)) && match(body, o.object, b);
  }
  return o.kind === 'OMA' && match(head!, o.applicant, b) && matchArgs(rest, o.arguments, b);
}

function variable(name: string): string {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) throw new TableRefusal(`variable ${JSON.stringify(name)} is not a GIAC identifier`);
  if (GIAC_CONSTANTS.has(name)) throw new TableRefusal(`variable ${name} is a GIAC constant`);
  return name;
}

/** GIAC source text of an OpenMath object, from the table only. */
export function tableGiacSource(o: OMObject): string {
  switch (o.kind) {
    case 'OMI': {
      if ('integer' in o && !Number.isSafeInteger(o.integer)) throw new TableRefusal('an OMI integer must be a safe JSON integer');
      const text = 'integer' in o ? String(o.integer) : o.decimal;
      return text.startsWith('-') ? `(${text})` : text;
    }
    case 'OMF': return o.decimal.startsWith('-') ? `(${o.decimal})` : o.decimal;
    case 'OMV': return variable(o.name);
    case 'OMS': {
      const leaf = leaves.find((l) => l.om === `${o.cd}.${o.name}`);
      if (leaf) return leaf.giac;
      break;
    }
    case 'OMA': {
      if (o.applicant.kind === 'OMS' && o.applicant.cd === 'nums1' && o.applicant.name === 'rational' && o.arguments.length === 2) {
        return `(${tableGiacSource(o.arguments[0]!)}/${tableGiacSource(o.arguments[1]!)})`;
      }
      if (o.applicant.kind === 'OMS' && o.applicant.cd === 'complex1' && o.applicant.name === 'complex_cartesian' && o.arguments.length === 2) {
        return `((${tableGiacSource(o.arguments[0]!)})+(${tableGiacSource(o.arguments[1]!)})*i)`;
      }
      break;
    }
  }
  for (const e of entries) {
    const b: Bindings = new Map();
    if (!match(e.om, o, b)) continue;
    const [name, ...params] = e.giac as [string, ...Pattern[]];
    const args = params.flatMap((p): string[] => {
      if (p === '#*') return (b.get('#*') as OMObject[]).map(tableGiacSource);
      if (typeof p === 'string' && p.startsWith('#')) return [tableGiacSource(b.get(p) as OMObject)];
      return [String(p)];
    });
    if (e.input === 'infix' && args.length > 1) return args.map((a) => `(${a})`).join(` ${name} `);
    return `${name}(${args.join(', ')})`;
  }
  throw new TableRefusal(`no GIAC form in giac-openmath for ${JSON.stringify(o).slice(0, 120)}`);
}
