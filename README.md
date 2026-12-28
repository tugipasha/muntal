# MUNTAL — Posel United Nations Conference

A dark, architectural React web application for MUNTAL (Model United Nations in Izmir, Türkiye), built with React, Vite, custom WebGL/Canvas2D shaders, and Lenis smooth scrolling.

## Features

- **3D Spiral Gallery Hero**: Instanced curved-tile spiral with custom WebGL/Canvas2D rendering and smooth post-convergence intro reveal.
- **Lenis Smooth Scroll & Parallax**: Synchronized scroll progress bar, mouse tilt, and section navigation.
- **01 — Letter**: Secretary General’s welcome letter.
- **02 — Committees**: 3D cylindrical carousel showcasing WHO, ECOFIN, SOCHUM, UNODC, UNOOSA, HOR, and JCC with interactive committee dossiers.
- **03 — Secretariat & Leadership**: 3D cylindrical carousel for the Secretariat team with AVIF/WebP progressive imagery.
- **04 — Applications**: 5 multi-step application tracks (Delegate, Delegation, Chairboard, Press, Administrative) with validation and normalized payload builders (legacy Google Sheets integration removed ahead of the new admin backend).

## Development & Build

```bash
npm install
npm run dev
npm run build
```

## Structure

- `src/App.jsx` — Top-level layout, scroll orchestration, modal state, and SEO origin sync
- `src/components/` — Hero, Navbar, Letters, CommitteesSection, CommitteeDossierModal, TeamSection, ApplySection, ApplyModal, Footer, ScrollProgressBar, ErrorBoundary
- `src/committees-data.js` — Committee records
- `src/team.js` — Secretariat records
- `src/apply.js` — Application track schemas
- `src/api.js` — Normalized application payload builders
- `src/utils/` — Carousel math & modal focus trap utilities
