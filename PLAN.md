# Recipes Web Application — Architecture & Implementation Plan

## 1. Vision & Core Principles

Build a fast, public-first recipe web application backed directly by Markdown files in this repository. Every recipe is immediately readable, searchable, sortable, filterable, and exportable without friction.

### Non-Negotiable Rules (Zero Gatekeeping)
- **No login walls or accounts:** Every recipe, filter, sort mode, print view, and export is 100% accessible anonymously.
- **No paywalls or "member-only" tiers:** All content and features are free and public.
- **No dark patterns or popups:** No newsletter modals, cookie-consent banners (zero tracking cookies used), or ad clutter.
- **Recipe-first layout:** No multi-paragraph SEO life stories before ingredients—every page opens straight into the title, metadata summary, ingredients, and instructions.
- **Open & portable data:** Recipes live as human-readable `.md` files with YAML frontmatter under `recipes/`, so the collection remains usable directly in Git, any Markdown viewer, or any future tool.

---

## 2. Content Format & Data Model

### Directory Layout
```text
recipes/
├── recipes/
│   └── teriyaki-jerky-whiskey-mushroom-ribeye-dinner.md
├── PLAN.md
├── package.json
└── src/                      # Static web app (added in Phase 2)
```

### Markdown Frontmatter Schema
Every recipe `.md` file uses structured YAML frontmatter validated at build time (e.g., via Zod):

| Field | Type | Purpose |
| :--- | :--- | :--- |
| `title` | `string` | Display title |
| `slug` | `string` | URL-safe unique identifier |
| `date_added` | `YYYY-MM-DD` | Sort by newest / oldest |
| `updated_at` | `YYYY-MM-DD` *(optional)* | Sort by recently refined |
| `course` | `string[]` | e.g., `Dinner`, `Snack`, `Side`, `Sauce`, `Dessert` |
| `proteins` | `string[]` | e.g., `Beef`, `Chicken`, `Pork`, `Seafood`, `Vegetarian` |
| `key_ingredients` | `string[]` | Normalized tags for ingredient include/exclude filters |
| `equipment` | `string[]` | e.g., `Cast-Iron Skillet`, `Dehydrator`, `Grill`, `Dutch Oven` |
| `methods` | `string[]` | e.g., `Marinating`, `Searing`, `Dehydrating`, `Smoking` |
| `flavor_profile` | `string[]` | e.g., `Savory`, `Umami`, `Spicy`, `Sweet & Boozy` |
| `dietary` | `string[]` *(optional)* | e.g., `Gluten-Free`, `Dairy-Free`, `High-Protein` |
| `active_minutes` | `number` *(optional)* | Hands-on time for sorting & time-bucket filters |
| `total_minutes` | `number` *(optional)* | Total elapsed time including marinating/resting |
| `difficulty` | `Easy \| Intermediate \| Project` | Effort filter and sort order |
| `servings` | `string \| number` *(optional)* | Base yield for client-side scaling |
| `multi_part` | `boolean` | Flags multi-component meals (e.g., main + sauce + garnish) |
| `has_experiment_notes` | `boolean` | Flags recipes that include a "Things to Try Next Time" log |

Derived automatically during the build step:
- `ingredient_count`: Parsed count of bulleted ingredients across all parts.
- `part_count`: Number of recipe sections/parts.
- `search_text`: Normalized plaintext across title, ingredients, instructions, plating, and experiment notes.

---

## 3. Full Sorting & Filtering Design

All filtering, searching, and sorting run instantaneously in the browser against a prebuilt static index (`/recipes-index.json`), with complete state synced to URL query parameters so any view can be shared or bookmarked.

### Filtering Capabilities
1. **Instant Full-Text Search:** Matches titles, ingredients, instructions, equipment, and "Things to Try Next Time" notes (powered by a lightweight client-side engine such as MiniSearch or Fuse.js).
2. **Faceted Multi-Select Filters (with live item counts):**
   - **Course** (`Dinner`, `Snack`, `Sauce`, `Side`, etc.)
   - **Protein** (`Beef`, `Pork`, `Poultry`, `Seafood`, `Plant-Based`)
   - **Key Ingredients — Include & Exclude:**
     - *Include:* e.g., show recipes containing `Mushrooms` and `Whiskey`
     - *Exclude:* e.g., hide recipes containing `Dairy` or `Shellfish`
   - **Equipment** (`Cast-Iron Skillet`, `Dehydrator`, `Oven`, `Grill`, etc.)
   - **Cooking Method** (`Searing`, `Marinating`, `Dehydrating`, `Reduction Sauce`, etc.)
   - **Flavor Profile & Dietary Tags**
   - **Difficulty / Scope** (`Easy`, `Intermediate`, `Project`, plus `Multi-part meals` toggle and `Has "Next Time" notes` toggle)
   - **Time Range** (e.g., `≤ 30 min`, `30–60 min`, `1–2 hrs`, `Overnight / Project`, using `active_minutes` or `total_minutes`)
3. **Filter Logic Controls:**
   - Clear visual active-filter chips with one-click removal and "Reset all filters".
   - Optional `Match ALL (AND)` vs `Match ANY (OR)` toggle within multi-select facets.
   - Shareable URL state (e.g., `/?protein=Beef&method=Searing&sort=newest`).

### Sorting Capabilities
Users can switch between **Card Grid** view and **Sortable Data Table** view:
- **Sort Options:**
  - Relevance (default when search query is non-empty)
  - Date Added (Newest first / Oldest first)
  - Last Updated (Newest first)
  - Title (A–Z / Z–A)
  - Active Time (Shortest first / Longest first)
  - Total Time (Shortest first / Longest first)
  - Ingredient Count (Fewest first / Most first)
  - Difficulty (`Easy → Project` / `Project → Easy`)
- **Table View Columns:** Clickable headers with `aria-sort` indicators for Title, Course, Protein, Equipment, Active Time, Total Time, Ingredients, Difficulty, and Date Added.

---

## 4. Recipe Page & Kitchen UX

Designed specifically to stay usable on a phone or tablet next to a hot stove:
- **Multi-Part Layout:** Multi-part recipes (like a jerky + sauce + steak + garnish dinner) render a sticky section jump-bar and clearly separate each part's ingredients and steps, highlighting cross-part dependencies (e.g., saving leftover marinade for the sauce).
- **Interactive Checkboxes (Local Only):** Tap ingredients as you gather/measure them and tap steps as you complete them (persisted per slug in `localStorage`, no account required).
- **Keep Screen On:** Optional toggle using the browser Screen Wake Lock API so tablets/phones do not sleep mid-cook.
- **Scale Servings (`0.5x`, `1x`, `2x`, custom):** Parses numeric quantities in ingredient lines to scale measurements cleanly on the fly.
- **Inline Step Timers:** Automatically detects duration phrases in steps (e.g., `60 seconds`, `1–2 minutes`, `5–10 minutes`) and offers one-tap countdown timers.
- **Experiment Notes Callout:** Dedicated styling for `Things to Try Next Time` so future adjustments stand out clearly.
- **Clean Print & Raw Export:**
  - `@media print` stylesheet removes navigation/buttons and formats ingredients + steps cleanly onto minimal pages.
  - One-click **Download `.md`** and **Copy Markdown** buttons on every recipe.

---

## 5. Technical Stack & Zero-Cost Hosting

### Recommended Architecture: Static Site Generation (SSG)
- **Framework:** **Astro** (or **Vite + React/TypeScript**) with **Tailwind CSS**.
  - Astro ships zero unnecessary JS by default for individual recipe pages and hydrates a lightweight interactive island (React/Svelte/Solid) for the filter/sort explorer and kitchen helpers.
- **Build-Time Content Pipeline:**
  - `gray-matter` + `zod` validates every `recipes/*.md` file during `npm run build` (failing fast if frontmatter is malformed).
  - `remark` / `rehype` compiles Markdown into semantic HTML.
  - Build script emits:
    - Static HTML route per recipe (`/recipes/<slug>/`) with OpenGraph & Schema.org `Recipe` JSON-LD metadata.
    - `/recipes-index.json` (lightweight searchable/sortable index for client-side filtering).
    - `/recipes-full.json` (open public JSON dump of the whole collection).
    - `/feed.xml` (RSS/Atom feed of newly added/updated recipes).
- **Hosting & CI/CD:**
  - **GitHub Pages** or **Cloudflare Pages** (free, unlimited public bandwidth, HTTPS, zero server upkeep).
  - GitHub Actions workflow validates Markdown schemas on every commit/PR and auto-deploys the static bundle on push to `main`.
- **Privacy & Performance:**
  - Zero third-party trackers, zero ad networks, zero external font/script bloat.
  - Accessible keyboard navigation, high-contrast light and dark themes, and mobile-first touch targets.

---

## 6. Implementation Phases

1. **Phase 1 — Repository & Content Standard (Current)**
   - Initialize `recipes` GitHub repository.
   - Store initial recipe in `recipes/` using standardized YAML frontmatter + structured Markdown sections.
   - Finalize `PLAN.md`.
2. **Phase 2 — Build Pipeline & Explorer UI**
   - Scaffold Astro + TypeScript + Tailwind project.
   - Implement Zod schema validation for `recipes/*.md` and generate `/recipes-index.json`.
   - Build the main browse view with full-text search, multi-facet include/exclude filters, URL query-param sync, and Grid + Sortable Table views.
3. **Phase 3 — Kitchen-Ready Recipe View & Exports**
   - Render multi-part recipes with jump navigation, ingredient/step checkboxes, serving scaler, Wake Lock toggle, inline timers, and print CSS.
   - Add raw `.md` download, `/recipes-full.json`, and `/feed.xml`.
4. **Phase 4 — Public Deployment & Automation**
   - Configure GitHub Actions for schema checks + automated deployment to GitHub Pages / Cloudflare Pages.
   - Verify Lighthouse accessibility/performance scores and mobile usability.
