# mathjson-openmath

Convert mathematical expressions from [MathJSON](https://mathlive.io/math-json/)
(MathLive, CortexJS Compute Engine) to [OpenMath](https://openmath.org/), the
semantic standard of computer algebra systems, without guessing: what has no
OpenMath symbol is refused, with a reason.

> **Status:** in development. See the [requirements](docs/requirements.md).

```
MathLive → MathJSON ─► mathjson-openmath ──────► OpenMath ─► giac-wasm/openmath ─► Giac
                     └► mathjson-openmath/giac ─► Giac input: OpenMath parts + a marked
                                                  fallback for what the table lacks
```

- The main entry is engine-neutral: no dependency on Compute Engine or on any
  computer algebra system. It uses the same official Content Dictionaries as
  [giac-openmath](https://github.com/JuliaGiac/giac-openmath).
- Used by [CAScad](https://github.com/s-celles/CAScad) and
  [Progressive Web Office](https://github.com/s-celles/progressive-web-office).

## Licence

MIT, © 2026 Sébastien Celles.
