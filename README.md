# Hexblade

**Hexblade** is a zero-dependency TypeScript tactical combat engine and pure Canvas 2D renderer designed around strict determinism, event sourcing, and grid-agnostic geometry.

## Core Design Principles

1. **Deterministic by Construction** — All randomness flows through an explicit, serializable seeded PRNG (`RngState`). No `Math.random()`, no wall-clock timestamps, and canonical tie-breaking everywhere.
2. **Event-Sourced Rebuild Oracle** — Every state mutation is emitted as an immutable `DomainEvent`. Replaying the event log via `replayEvents(events)` must produce a state byte-for-byte equivalent to live execution.
3. **Grid-Agnostic Topology** — The engine and Canvas renderer operate against a shared `GridTopology` contract supporting both **Square** (Chebyshev distance) and **Pointy-Top Hex** (axial/cube coordinates) arenas without duplicating simulation or rendering logic.
4. **Zero Runtime Dependencies** — Pure TypeScript and native Canvas 2D, built to stay fast, inspectable, and self-hostable.

## Workspace Structure

```text
hexblade/
├── packages/
│   ├── engine/     # @hexblade/engine — Seeded PRNG, GridTopology (Square/Hex), event-sourced tactical reducer
│   └── canvas/     # @hexblade/canvas — Camera transforms and topology-agnostic Canvas 2D viewport
└── playground/     # Minimal Vite arena for interactive verification
```

## Getting Started

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm build
pnpm dev
```

## Current Baseline (`v0.1.0`)

- **Seeded PRNG (`@hexblade/engine`)**: Pure immutable Mulberry32 generator with dice helpers (`rollDice`).
- **Grid Topologies (`@hexblade/engine`)**: `SquareGrid` and `HexGrid` implementing bounds, canonical neighbor ordering, exact metric distances, polygon vertices, and pixel hit-testing (`toPixel` / `fromPixel`).
- **Event-Sourced Encounter Loop (`@hexblade/engine`)**: Initiative ordering with canonical tie-breaks, command validation (`move`, `attack`, `end_turn`), immutable event log, and `replayEvents()` rebuild oracle.
- **Canvas 2D Viewport (`@hexblade/canvas`)**: HiDPI pan/zoom camera, topology-agnostic cell rendering, unit tokens with HP bars, active turn highlights, and pointer hit-testing.
- **Interactive Playground (`playground/`)**: Sample skirmish with live Hex/Square topology switching, click-to-move/attack, deterministic event log, and live replay-oracle verification.
