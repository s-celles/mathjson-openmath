# Requirements — mathjson-openmath

**Status: validated by the maintainer on 28 November 2026 (revision 2); version 0.1.0 implements most of it.**

Requirements in [EARS](https://alistairmavin.com/ears/) notation, with
[MoSCoW](https://en.wikipedia.org/wiki/MoSCoW_method) priorities:
**M** must, **S** should, **C** could, **W** won't (this time).
Status: ✅ implemented · 🚧 partly implemented · 📋 planned.

## 1. Vision

`mathjson-openmath` turns what the user typed — MathJSON, written by MathLive
and the CortexJS Compute Engine — into something a computer algebra system can
evaluate, without guessing. It has two entry points:

- **`mathjson-openmath`**, engine-neutral: MathJSON → [OpenMath](https://openmath.org/),
  with the official Content Dictionaries of
  [giac-openmath](https://github.com/JuliaGiac/giac-openmath). What has no
  OpenMath symbol is refused, with the reason.
- **`mathjson-openmath/giac`**: MathJSON → GIAC input. What the table maps goes
  through OpenMath (`giac-wasm/openmath`); what it does not map yet goes through a
  **marked direct fallback** (lists, matrices, user function calls, `sign`,
  `series`, the CAS commands, definitions). Each case leaves the fallback when
  giac-openmath maps it.

Users: [CAScad](https://github.com/s-celles/CAScad) and
[Progressive Web Office](https://github.com/s-celles/progressive-web-office)
(CAS-007), which turns its own expression tree into MathJSON first.

```mermaid
flowchart LR
  IN["MathLive / PWO Expr"] -- MathJSON --> CORE["mathjson-openmath"]
  IN -- MathJSON --> GIACENTRY["mathjson-openmath/giac"]
  CORE -- OpenMath --> GWO["giac-wasm/openmath"] --> GIAC[("GIAC")]
  GIACENTRY -- "GIAC input: OpenMath parts<br/>and a marked fallback" --> GIAC
```

## 2. MathJSON input (IN)

| ID | Pri | Status | Requirement |
|---|---|---|---|
| IN-001 | M | ✅ | The library shall accept the MathJSON produced by Compute Engine 0.55 to 0.169 and later: canonical and non-canonical forms, numbers as JSON numbers, strings or `{ num }` objects, bounds as `Limits` or `Tuple`, bodies as `Function` with or without `Block`, and the limit direction as an operand or as `Superplus`/`Superminus`. |
| IN-002 | M | ✅ | If an expression holds an unresolved juxtaposition (`InvisibleOperator`), then the library shall refuse it, since a product and a function call cannot be told apart. |
| IN-003 | M | ✅ | If a symbol name does not match `[A-Za-z][A-Za-z0-9_]*` (as `giac-wasm/openmath` requires), then the library shall refuse it; Greek letters arrive from MathJSON as names such as `alpha`. |

## 3. Conversion to OpenMath (CONV)

| ID | Pri | Status | Requirement |
|---|---|---|---|
| CONV-001 | M | ✅ | The library shall convert a MathJSON expression to an OpenMath object in the OpenMath 2.0 JSON encoding, as `giac-wasm/openmath` reads it ([JuliaGiac/giac#22](https://github.com/JuliaGiac/giac/issues/22)): `OMA {applicant, arguments}`, `OMBIND {binder, variables, object}`, `OMS {cd, name}`, `OMV {name}`, `OMI`, `OMF`. It shall not produce `OMSTR`, `OMB`, `OME`, `OMATTR`, `OMFOREIGN` or `OMR`. |
| CONV-002 | M | ✅ | The library shall only produce symbols of the official Content Dictionaries and entries of the giac-openmath table it is pinned to (table d7311e7 at first). |
| CONV-003 | M | ✅ | If a node has no mapping, then the library shall refuse the conversion and return every refused node with its path in the MathJSON expression, its operator and the reason, instead of a partial or guessed result. |
| CONV-004 | M | ✅ | The library shall convert numbers exactly: integers of any size to `OMI` (`integer` as a JSON number only within ±2^53, otherwise the `decimal` string), rationals to `nums1.rational`, complex numbers to `complex1.complex_cartesian`, and decimals to `OMF {decimal}`; where the caller asks for exact input, it shall refuse decimals. |
| CONV-005 | M | ✅ | The library shall convert `Pi`, `ExponentialE`, `ImaginaryUnit`, `PositiveInfinity` and `NegativeInfinity` to `nums1` symbols, and other symbols to `OMV`: a user's variable named `e` or `i` arrives as the MathJSON symbol `e` or `i` (not `ExponentialE`, `ImaginaryUnit`) and is an `OMV`, which giac-wasm/openmath then refuses, as GIAC reads these names as its constants. |
| CONV-006 | M | ✅ | The library shall convert arithmetic (n-ary `Add` and `Multiply`, `Subtract`, `Negate`, `Divide`, `Power`, `Sqrt`, `Root(x, n)`, `Abs`, `GCD`, `LCM`, `Factorial`), elementary functions (`Ln`, `Log` with or without base, `Lg`/`Log10`, `Exp`, `Sin`…`Cot`, `Sec`, `Csc`, their inverses, `Sinh`, `Cosh`, `Tanh` and their inverses), rounding (`Floor`, `Ceil`, `Round`, `Truncate`), `Max`, `Min`, and complex parts (`Real`, `Imaginary`, `Conjugate`, `Argument`). |
| CONV-007 | M | ✅ | The library shall convert relations (`Equal`, `NotEqual`, `Less`, `LessEqual`, `Greater`, `GreaterEqual`) and logic (`And`, `Or`, `Not`, `Xor`); an `Equal` shall always be `relation1.eq`, never an assignment. |
| CONV-008 | M | ✅ | The library shall convert calculus with bound variables, binding the same variable as the one applied to: derivatives (`D`, `Derivative`, of order n) to nested `calculus1.diff` of a `fns1.lambda`; indefinite integrals to `calculus1.int` and definite ones to `calculus1.defint`; `Sum` and `Product` with integer bounds to `interval1.integer_interval` and a `fns1.lambda`; and `Limit` to `limit1.limit` with `both_sides`, `above` or `below`. |
| CONV-009 | S | 🚧 | When giac-openmath maps them, the library shall convert lists (`List` → `list1.list`), matrices (`Matrix` → `linalg2.matrix` of `matrixrow`), `Determinant` and `Transpose` (`linalg1`), user function calls (`["f", x]` → `apply(OMV f, x)`), the other hyperbolic functions (`Coth`, `Sech`, `Csch` and inverses) and plain lambdas; until then it shall refuse them with a reason. |

## 4. GIAC input (GIAC) — `mathjson-openmath/giac`

| ID | Pri | Status | Requirement |
|---|---|---|---|
| GIAC-001 | M | ✅ | The library shall offer `toGiac(mathjson, { giacSource })`, where `giacSource` is the function of `giac-wasm/openmath` given by the application, returning `{ source, om?, fallback }`: `source` is GIAC input ready for `eval`; `om` is present when the whole expression went through OpenMath (the application may then call `evalOpenMath(om)`); `fallback` lists every node written by the direct fallback, with its path, operator and reason. |
| GIAC-002 | M | ✅ | The library shall write a subexpression through OpenMath and the given `giacSource` whenever the table maps it, and through the direct fallback only otherwise. |
| GIAC-003 | M | ✅ | The direct fallback shall write GIAC text for: lists and matrices, user function calls, `Sign`, `Coth` and the other functions missing from the table, `Determinant`, and the commands `Simplify`, `Expand`, `Factor`, `Solve` (an equation or a system, with the unknowns), `Series` (`series(f, x=a, n)`), `N`/`evalf` (with a number of digits), and `Integrate`/`D`/`Limit` written as commands. Its rules come from CAScad's tested converter (`js/mathjson-giac.js`). |
| GIAC-004 | M | ✅ | The library shall write definitions as GIAC assignments, outside OpenMath: `a := 3` as `a := id(<value>)`, and `f(x) := body` as `f := unapply(<body>, x)` (or a plain lambda once the table maps it). |
| GIAC-005 | M | ✅ | The library shall never let an equation become an assignment: `source` shall be wrapped in `id(…)` wherever a `=` could be read as an assignment (at the root, in a top-level list). |
| GIAC-006 | M | 🚧 | The direct fallback shall be removable case by case: when a case gets a giac-openmath entry, a test of the shared corpus shall move it from the fallback to the OpenMath path. |

## 5. Conversion from OpenMath (BACK)

| ID | Pri | Status | Requirement |
|---|---|---|---|
| BACK-001 | S | 📋 | The library shall convert the OpenMath objects it produces back to MathJSON, so that structured results can be shown and edited in MathLive. |
| BACK-002 | S | 📋 | If an OpenMath object holds a symbol the library does not map, then it shall refuse it with the symbol and the reason. |

## 6. Interface and distribution (API)

| ID | Pri | Status | Requirement |
|---|---|---|---|
| API-001 | M | ✅ | The library shall offer `toOpenMath(mathjson, options)`, returning `{ om }` or `{ refused: [{ path, operator, reason }] }`, and shall not throw on well-formed MathJSON. |
| API-002 | M | ✅ | The library shall export an error type, `UnsupportedNodeError`, carrying the MathJSON path, the operator and the reason, for callers that prefer exceptions (`toOpenMathOrThrow`, `toGiacOrThrow`). |
| API-003 | M | ✅ | The library shall have no runtime dependency (no Compute Engine, no GIAC: `giacSource` is passed in) and shall run in browsers, Bun and Node as ES modules with TypeScript declarations. |
| API-004 | M | 🚧 | The library shall be distributed as built ES modules from a GitHub tag (`dist-vX.Y.Z`), as `@scelles/collab` is, so that applications pin an exact version; it shall follow Semantic Versioning. |
| API-005 | C | 📋 | The library could serialise its OpenMath output as Strict Content MathML (the same Content Dictionaries in XML). |

## 7. Quality (QA)

| ID | Pri | Status | Requirement |
|---|---|---|---|
| QA-001 | M | ✅ | Every mapping, every fallback rule and every refusal shall be covered by a unit test. |
| QA-002 | M | ✅ | The tests shall check the produced objects against the shared corpus of giac-openmath (`test/fixtures/openmath-to-giac.json`, pinned at 69bd62b, 48 cases on table d7311e7): each case paired with a MathJSON input in this repository shall produce the case's `om`, and the refused cases shall be refused for the same node. |
| QA-003 | M | 🚧 | The tests shall include the LaTeX → MathJSON cases of CAScad (`tests/mathjson-giac.test.ts`) and the constructs of PWO's math cells, parsed by a pinned Compute Engine (a development dependency only). |
| QA-004 | S | 🚧 | When a release of `giac-wasm` includes `giac-wasm/openmath`, the tests shall evaluate the `source` of every case with GIAC and compare it with the expected value. |
| QA-005 | M | ✅ | The continuous integration shall type-check, test and build every change. |

## 8. Not in scope (W)

- Parsing LaTeX: MathLive or Compute Engine does it; the library starts from MathJSON.
- Writing the OpenMath → GIAC part of the table: `giac-wasm/openmath` does it (`giacSource`).
- Private Content Dictionaries for CAS commands (the maintainer's decision: commands without an official symbol stay in the fallback).
- Presentation MathML: it describes layout, not meaning.
