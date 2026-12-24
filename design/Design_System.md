# DawaCheck visual design system

## Design intent

Professional, approachable and calm. The site is aimed at adults, caregivers and pharmacists who may be working on affordable smartphones. Priorities are large search actions, straightforward comparison tables, simple navigation, accessibility and prominent safety boundaries. No commercial "Buy now" call-to-action is included, because DawaCheck does not sell medicines.

## Palette

| Token | Hex | Purpose |
|---|---|---|
| Ink / headings | `#12333B` | High-contrast headings, icons, primary text |
| Deep ink | `#0C262C` | Emphatic content and dark CTA backgrounds |
| Primary teal | `#087C70` | Search buttons, links and active navigation |
| Deep teal | `#07675E` | Hover state, active emphasis |
| Pale mint | `#E5F5EF` | Trust-oriented supporting sections |
| Warm off-white | `#F7F9F7` | Background canvas |
| Orange / caution | `#ED9B5A` | Sample-data warning accents, never the sole signal |
| Border | `#E4EBE9` | Separation without overwhelming UI |

**Contrast:** body content uses dark text against white/off-white. Action buttons use white text against deep teal. Text, state and labels accompany colored status indicators. Production must validate every interactive state against WCAG 2.1 AA.

## Type scale and fonts

- Display/headers: **Plus Jakarta Sans** 700/800, with system-ui fallback; large, rounded but professional letterforms.
- Body/forms/buttons: **DM Sans** 400-700, with system-ui fallback; optimized for readable short labels and text.
- Urdu-mode concept uses system Urdu-capable fonts where available. The Urdu switch intentionally translates only key labels and the hero, not every screen; full translation and RTL support remain future work.
- Mobile heading sizes use `clamp(...)` and layout breakpoints at 1120, 920, 680 and 405 px.

## Core components

Navbar (desktop and mobile) | search field | medicine product mockup | result cards | price comparison table | safety warning | local pharmacy report list | abstract stock map | saved-medicine button | demo sign-in modal | form fields | guides and footer.

## Rationale

- Search is the primary action above the fold, matching the SRS priority for name and ingredient search.
- Medicine cards lead to a detail page where unit price and exact-match differences are unambiguous.
- Sample-data badges distinguish conceptual UI from authoritative pricing.
- Pharmacy reports carry a timestamp and clear stock state, but do not claim to represent live availability.
- Forms clearly state that no information is submitted to a real service.
- Layout uses semantic HTML, focus-visible outlines, text labels, CSS-only art and SVG icons, with no heavyweight visual dependency.
