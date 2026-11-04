# ReactDrops Refracted Text source

Integrated into Xeno's Quiz Engine 1.4.0, 1 November 2026.

## Upstream

- Component ID: `refracted-text`
- Registry URL: https://reactdrops.dev/r/refracted-text.json
- Official repository: https://github.com/crisjavr/reactdrops
- Source commit: `41f8fb791a7c2650474d276d3841df24681f47ee`
- Published registry path: `apps/catalog/public-release/r/refracted-text.json`
- Registry dependencies: none beyond the app's existing React runtime.

## Installation

The exact requested command was run in the project:

```sh
npx shadcn@latest add https://reactdrops.dev/r/refracted-text.json
```

The CLI could not fetch the registry through the environment's network proxy. The official published registry JSON was then obtained from the official Git repository at the commit above. Running shadcn against that local JSON was also attempted; its subsequent download of `https://ui.shadcn.com/r/colors/neutral.json` was blocked. The four files listed in the registry were therefore written unchanged from their `content` fields to `src/components/`. This is the upstream component, not a recreation of its appearance.

`components.json` supplies the project aliases for future shadcn additions. The raw registry package is not shipped as a reusable component package.

## Source integrity

All four upstream files, including their license notices and embedded font, are unmodified. The SHA-256 values are:

| File | SHA-256 |
| --- | --- |
| `src/components/refracted-text.tsx` | `dac51cbbe9e2d8c759e0bc0869fa755cf3ca3c1d93b24b0e1b5db57f4244d91a` |
| `src/components/refracted-renderer.ts` | `aa22c9ab18a11c63d2fb7b75b446b8f5139fbdb5c9d400905dee5e3fc3d19530` |
| `src/components/refracted-glyph-rounding.ts` | `5ed4d0512e85f741d3987f9fdfba97bc28bda9c1c329877af539e0622accf59d` |
| `src/components/refracted-text.css` | `ee22e3a627ff5f096b03cb3c27e76a56b07241bd191ac22b1ead73cceebc5d64` |

`src/Example.tsx` applies the supplied configuration with the display text updated to XENO. `HomeHero.tsx` lazy-loads that example into a responsive frame; frame styling lives in `src/index.css`. A frame-scoped CSS rule sizes the upstream no-WebGL text fallback to its container so the requested 400px font size does not clip it on smaller panels. Changes to integration styling do not alter the shader or its exported API.

## Preserved component behavior

The original WebGL 2 shader, character lift/easing/stagger controls without opacity fading, canvas-anchored beam and `beamFollowsLift`, independent `animateBeam`, shared word-wide beam flow, continuous static-text cycle, decelerating light pass, glyph-contour refraction, fixed/cursor beam path, independent palette and spectral controls, local cursor deformation, full beam steering, edge lighting and reduced-motion rendering remain in the upstream source. The example leaves those controls at the user's requested values; it does not expose a settings panel to players.

## Notices

The ReactDrops Component License 1.0 remains in each upstream source file. The stylesheet retains its font copyright and SIL Open Font License notices. These files are distributed only as an integrated part of this finished quiz application for the client's use and maintenance.
