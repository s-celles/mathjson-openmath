# mathjson-openmath

Convert mathematical expressions from [MathJSON](https://mathlive.io/math-json/)
(MathLive, CortexJS Compute Engine) to [OpenMath](https://openmath.org/), the
semantic standard of computer algebra systems, without guessing: what has no
OpenMath symbol is refused, with the path of the node and the reason. A second
entry writes GIAC input, through OpenMath where possible and through a marked
fallback otherwise.

```mermaid
flowchart LR
  ML["MathLive<br/>Compute Engine"] -- MathJSON --> CORE["toOpenMath<br/><i>mathjson-openmath</i>"]
  PWO["PWO expression tree"] -- "adapter to MathJSON" --> CORE
  CORE -- "OpenMath JSON" --> EVAL["evalOpenMath<br/><i>giac-wasm/openmath</i>"]
  ML -- MathJSON --> GIACENTRY["toGiac<br/><i>mathjson-openmath/giac</i>"]
  GIACENTRY -- "OpenMath parts" --> SRC["giacSource<br/><i>giac-wasm/openmath</i>"]
  SRC -- "GIAC text" --> GIACENTRY
  GIACENTRY -- "GIAC input in id(…),<br/>with a marked fallback" --> RUN["giac.eval<br/><i>giac-wasm</i>"]
  EVAL --> GIAC[("GIAC")]
  RUN --> GIAC
  TABLE[["giac-openmath table"]] -. "symbols and entries" .-> CORE
  TABLE -. "GIAC forms" .-> SRC
```

- **Engine-neutral** main entry, **no runtime dependency** (no Compute Engine,
  no GIAC). It produces the OpenMath 2.0 JSON encoding read by
  `giac-wasm/openmath`, with the Content Dictionaries and entries of
  [giac-openmath](https://github.com/JuliaGiac/giac-openmath) (table `d7311e7`).
- Used by [CAScad](https://github.com/s-celles/CAScad) and
  [Progressive Web Office](https://github.com/s-celles/progressive-web-office).
- Specified in [docs/requirements.md](docs/requirements.md) (EARS).

## Install

Pin an exact version from its dist tag:

```json
"dependencies": { "@scelles/mathjson-openmath": "github:s-celles/mathjson-openmath#dist-v0.1.0" }
```

An application without a build step can import `dist/index.js` and
`dist/giac/index.js` of that tag directly (ES modules).

## OpenMath

```ts
import { toOpenMath } from '@scelles/mathjson-openmath';

toOpenMath(['Add', 'x', 1]);
// { om: { kind: 'OMA', applicant: { kind: 'OMS', cd: 'arith1', name: 'plus' },
//         arguments: [{ kind: 'OMV', name: 'x' }, { kind: 'OMI', integer: 1 }] } }

toOpenMath(['Add', ['Sign', 'x'], ['List', 1, 2]]);
// { refused: [{ path: [1], operator: 'Sign', reason: 'sign has no symbol in arith1 or transc1' },
//             { path: [2], operator: 'List', reason: 'lists are not in giac-openmath yet (list1)' }] }
```

`toOpenMathOrThrow` throws an `UnsupportedNodeError` (with `path`, `operator`,
`reason` and every refusal) instead. The option `{ exact: true }` refuses
decimals.

Covered: numbers (integers of any size, rationals, complex numbers, decimals),
constants (`Pi`, `ExponentialE`, `ImaginaryUnit`, infinities, `True`, `False`),
arithmetic, elementary functions, relations, logic, rounding, `Max`/`Min`,
complex parts, and calculus with bound variables: derivatives of any order,
indefinite and definite integrals, sums and products, limits (one-sided
included). It reads the MathJSON forms of Compute Engine 0.55 to 0.169.

## GIAC input

```ts
import { toGiac } from '@scelles/mathjson-openmath/giac';
import { giacSource } from 'giac-wasm/openmath'; // once a giac-wasm release ships it

const r = toGiac(['factor', ['Add', ['Power', 'x', 4], -1]], { giacSource });
// r.source:   'id(factor(…))'  — ready for giac.eval; the inside comes from giacSource
// r.om:       absent, since part of it is not OpenMath
// r.fallback: [{ path: [], operator: 'factor', reason: '…' }]
```

- What the table maps goes through OpenMath and the `giacSource` you give
  (giac-wasm/openmath); `om` is set when the whole expression did, so you may
  call `evalOpenMath(om)` instead.
- The **fallback** writes lists, matrices, user function calls and commands
  (`factor`, `solve`, `simplify`…), `Sign`, `Binomial`, n-th roots (`surd`, the
  real root), the missing hyperbolic functions, `Determinant` and `Transpose`.
  Every node it writes is listed in `fallback`, so both routes can be tested.
  A case leaves the fallback when giac-openmath maps it.
- **Definitions** become GIAC assignments: `a := id(3)`, `f := unapply(body, x)`.
- The result is wrapped in `id(…)`, so a top-level `=` stays an equation (in
  giac-wasm, a top-level `x=1` assigns).

## Development

```bash
bun install
bun test           # unit tests, the giac-openmath corpus, and GIAC (giac-wasm 200.100.0)
bun run typecheck
bun run build      # dist/
```

The tests use a copy of the giac-openmath table and shared corpus
(`test/fixtures/giac-openmath`, pinned, hashes checked) and a table-driven
`giacSource` that stands in for giac-wasm/openmath's.

Releasing: bump `version` in `package.json`, update `CHANGELOG.md`, then push a
tag `vX.Y.Z`; the `Dist` workflow publishes `dist-vX.Y.Z`.

## Licence

MIT, © 2026 Sébastien Celles. The vendored test files of giac-openmath are MIT,
© Sébastien Celles and the JuliaGiac contributors.
