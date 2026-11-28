/** Where a node is in a MathJSON expression: array indices from the root. */
export type Path = number[];

/** A node that could not be converted, and why. */
export interface Refusal {
  /** Path of the node in the MathJSON expression (0 is the operator). */
  path: Path;
  /** The operator of the node, or the symbol, number or kind of a leaf. */
  operator: string;
  reason: string;
}

/** Thrown by the `…OrThrow` functions: the first refusal, and all of them. */
export class UnsupportedNodeError extends Error {
  readonly name = 'UnsupportedNodeError';
  readonly path: Path;
  readonly operator: string;
  readonly reason: string;
  readonly refusals: Refusal[];

  constructor(refusals: Refusal[]) {
    const first = refusals[0] ?? { path: [], operator: '?', reason: 'refused' };
    super(`${first.operator} at [${first.path.join(', ')}]: ${first.reason}`);
    this.path = first.path;
    this.operator = first.operator;
    this.reason = first.reason;
    this.refusals = refusals;
  }
}
