// OpenMath objects in the OpenMath 2.0 JSON encoding, as giac-wasm/openmath
// reads them (JuliaGiac/giac#22): only the kinds this library produces.

/** An integer: `integer` when it is a safe JSON number, otherwise `decimal`. */
export type OMI = { kind: 'OMI'; integer: number } | { kind: 'OMI'; decimal: string };
/** A floating-point number, written as decimal text. */
export interface OMF { kind: 'OMF'; decimal: string }
/** A variable. */
export interface OMV { kind: 'OMV'; name: string }
/** A symbol of a Content Dictionary. */
export interface OMS { kind: 'OMS'; cd: string; name: string }
/** An application. */
export interface OMA { kind: 'OMA'; applicant: OMObject; arguments: OMObject[] }
/** A binding (here: `fns1.lambda`). */
export interface OMBIND { kind: 'OMBIND'; binder: OMObject; variables: OMV[]; object: OMObject }

export type OMObject = OMI | OMF | OMV | OMS | OMA | OMBIND;

export const oms = (cd: string, name: string): OMS => ({ kind: 'OMS', cd, name });
export const omv = (name: string): OMV => ({ kind: 'OMV', name });
export const oma = (applicant: OMObject, ...args: OMObject[]): OMA => ({ kind: 'OMA', applicant, arguments: args });
export const omf = (decimal: string): OMF => ({ kind: 'OMF', decimal });

/** `cd.name` applied to arguments. */
export const apply = (symbol: string, ...args: OMObject[]): OMA => {
  const [cd, name] = symbol.split('.') as [string, string];
  return oma(oms(cd, name), ...args);
};

/** `fns1.lambda` binding `variable` in `body`. */
export const lambda = (variable: string, body: OMObject): OMBIND => ({
  kind: 'OMBIND', binder: oms('fns1', 'lambda'), variables: [omv(variable)], object: body,
});

/** An integer from a bigint, a number or a decimal string. */
export function omi(value: bigint | number | string): OMI {
  const n = typeof value === 'bigint' ? value : BigInt(value);
  const asNumber = Number(n);
  return Number.isSafeInteger(asNumber) ? { kind: 'OMI', integer: asNumber } : { kind: 'OMI', decimal: n.toString() };
}
