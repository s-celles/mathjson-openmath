// mathjson-openmath: MathJSON (MathLive, CortexJS Compute Engine) → OpenMath,
// engine-neutral, refusing rather than guessing.

export { toOpenMath, toOpenMathOrThrow, type ToOpenMathOptions, type ToOpenMathResult } from './to-openmath.js';
export { UnsupportedNodeError, type Path, type Refusal } from './errors.js';
export type { OMA, OMBIND, OMF, OMI, OMObject, OMS, OMV } from './openmath.js';

/** The giac-openmath table whose Content Dictionaries and entries this version follows. */
export const GIAC_OPENMATH_TABLE = 'd7311e73ec014589259d03febc9d152b4b2b5dbd';
