# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-11-28

### Added
- `toOpenMath` / `toOpenMathOrThrow`: MathJSON → OpenMath (OpenMath 2.0 JSON encoding, as giac-wasm/openmath reads it), with the Content Dictionaries and entries of giac-openmath (table d7311e7): numbers (integers of any size, rationals, complex numbers, decimals, refused in exact mode), constants, arithmetic, elementary functions, relations, logic, rounding, `Max`/`Min`, complex parts, derivatives of any order, indefinite and definite integrals, sums and products, limits (one-sided included); the MathJSON forms of Compute Engine 0.55 to 0.169
- Refusals with the MathJSON path, the operator and the reason for whatever has no mapping (unresolved juxtapositions, names that are not plain identifiers, n-th roots other than the square root, lists, matrices, user functions…), and `UnsupportedNodeError`
- `mathjson-openmath/giac`: `toGiac` / `toGiacOrThrow` write GIAC input through OpenMath and a given `giacSource`, with a marked direct fallback (lists, matrices, user function calls and commands, `Sign`, `Binomial`, `surd`, missing hyperbolic functions, `Determinant`, `Transpose`), definitions as GIAC assignments, and `id(…)` so that an equation never becomes an assignment
- Tests against the shared corpus of giac-openmath (69bd62b) and against GIAC (giac-wasm 200.100.0)
