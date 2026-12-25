# Recipes Web Application — Architecture & Implementation Plan

## 1. Vision & Core Principles

Build a fast, public-first recipe web application backed directly by structured JSON files in this repository. Every recipe is immediately readable, searchable, sortable, filterable, collapsible by section, and exportable without friction.

### Non-Negotiable Rules (Zero Gatekeeping)
- **No login walls or accounts:** Every recipe, filter, sort mode, print view, and export is 100% accessible anonymously.
- **No paywalls or "member-only" tiers:** All content and features are free and public.
- **No dark patterns or popups:** No newsletter modals, cookie-consent banners (zero tracking cookies used), or ad clutter.
- **Recipe-first layout:** No multi-paragraph SEO life stories before ingredients—every page opens straight into the title, metadata summary, ingredients, and instructions.
- **Open & portable data:** Recipes live as clean, structured `.json` files under `recipes/`, so the collection is directly machine-readable, collapsible in any editor or UI, and easy to validate, fork, or consume by any tool.
- **Open Community Submissions (CC0 / No Copyright or Trademark):** Visitors can submit their own recipes (`/submit`) after explicitly accepting that submissions are 100% open and free (`CC0-1.0`) with zero copyright or trademark claims allowed (enforced both in the UI and server-side in `/api/recipes`).
- **Public Cloudflare hosting:** Hosted on Cloudflare Pages at `openkitchen.todd0042.dev`.

---

## 2. Content Format & Data Model

### Directory Layout
```text
recipes/
├── recipes/
│   └── teriyaki-jerky-whiskey-mushroom-ribeye-dinner.json
├── PLAN.md
├── package.json
└── src/                      # Static web app (added in Phase 2)
```

### Recipe JSON Schema (`recipes/*.json`)
Every recipe `.json` file follows a clean nested structure validated at build time (via Zod + JSON Schema) so each section (`classification`, `parts[]`, `plating`, `things_to_try_next_time`) is natively collapsible both in raw JSON and in the web UI:

| Path | Type | Purpose |
| :--- | :--- | :--- |
| `schema_version` | `string` | Schema version for safe forward migrations |
| `slug` | `string` | URL-safe unique identifier |
| `title` | `string` | Display title |
| `summary` | `string` | Concise 1–2 sentence overview |
| `date_added` | `YYYY-MM-DD` | Sort by newest / oldest |
| `updated_at` | `YYYY-MM-DD` *(optional)* | Sort by recently refined |
| `classification.course` | `string[]` | e.g., `Dinner`, `Snack`, `Side`, `Sauce`, `Dessert` |
| `classification.proteins` | `string[]` | e.g., `Beef`, `Chicken`, `Pork`, `Seafood`, `Vegetarian` |
| `classification.key_ingredients` | `string[]` | Normalized tags for ingredient include/exclude filters |
| `classification.equipment` | `string[]` | e.g., `Cast-Iron Skillet (x2)`, `Dehydrator`, `Grill`, `Dutch Oven` |
| `classification.methods` | `string[]` | e.g., `Marinating`, `Searing`, `Dehydrating`, `Reduction Sauce` |
| `classification.flavor_profile` | `string[]` | e.g., `Savory`, `Umami`, `Spicy`, `Sweet & Boozy` |
| `classification.dietary` | `string[]` *(optional)* | e.g., `Gluten-Free`, `Dairy-Free`, `High-Protein` |
| `classification.active_minutes` | `number` *(optional)* | Hands-on time for sorting & time-bucket filters |
| `classification.total_minutes` | `number` *(optional)* | Total elapsed time including marinating/resting |
| `classification.difficulty` | `Easy \| Intermediate \| Project` | Effort filter and sort order |
| `classification.servings` | `string \| number` *(optional)* | Base yield for client-side scaling |
| `classification.multi_part` | `boolean` | Flags multi-component meals (e.g., main + sauce + garnish) |
| `classification.has_experiment_notes` | `boolean` | Flags recipes that include a `things_to_try_next_time` log |
| `parts[]` | `object[]` | Collapsible recipe components with structured `ingredients[]` (`raw`, `quantity`, `unit`, `item`, `note`), `instructions[]` (`step`, `text`, `important`, `feeds_part`), and optional `waste_nothing` |
| `parts[].waste_nothing` *(optional)* | `object` | Collapsible `"WASTE NOTHING"` block at the end of a part (`ui.default_expanded: false`, `header`, `items[]` with `leftover`, `feeds_part`, `target_title`, `action`, optional `reusable_in_recipes[]`) |
| `plating` | `object` | Collapsible plating layout (`center`, `sides[]`) |
| `things_to_try_next_time` | `object` | Collapsible list of iterative cooking notes (`{ category, note }`) |
| `alterations[]` *(optional)* | `object[]` | Public, zero-charge community/personal alterations (`id`, `title`, `author`, `created_at`, `agreed_public_free: true`, `license: "CC0-1.0"`, `changes[]` targeting `part`, `target_type`, `index`, optional `find` substring, and `replacement`) |

Derived automatically during the build step:
- `ingredient_count`: Count of entries across `parts[].ingredients[]`.
- `part_count`: Length of `parts[]`.
- `search_text`: Normalized plaintext across `title`, `summary`, `parts[].ingredients[].raw`, `parts[].instructions[].text`, `plating`, and `things_to_try_next_time.notes[]`.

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

## 4. Layout, Navigation & Kitchen UX

### Site Organization (3 Primary Views)
1. **Browse Recipes (`/`):**
   - Full-text search bar, sort selector, and `Card Grid` / `Sortable Table` view toggle.
   - Collapsible filter sidebar (drawer on mobile) with live counts and URL query-param sync.
2. **What's On Hand (`/pantry`):**
   - Ingredient-first finder: enter or tap ingredients currently in your kitchen (plus one-click common staples like salt, pepper, butter, garlic, onion).
   - **Optional Local Vision LLM Photo Scan (Phase 5):** Three optional image dropzones—**Fridge**, **Spice Pantry**, and **Sauce Pantry**—that send photos strictly to a local Vision LLM endpoint configured by the user (e.g., local Ollama `http://127.0.0.1:11434/v1`) and populate editable ingredient chips. No photos are uploaded to Cloudflare or any remote third-party service.
   - **Match Ranking:** Groups recipes into **Ready to Cook (100% match)**, **Almost There (missing 1–2 items, showing exact missing ingredients)**, and **Partial Match (sorted by match %)**.
3. **Waste Nothing (`/waste-nothing`):**
   - Dedicated index of leftover/byproduct ideas across all recipes (e.g., *Leftover Jerky Marinade → Whiskey-Mushroom Cream Sauce*, *Strained Pineapple Juice*, *Trimmed Beef Fat → Tallow*) so nothing gets thrown away.

### Recipe Page & Kitchen UX
Designed specifically to stay usable on a phone or tablet next to a hot stove:
- **Collapsible Multi-Part Layout:** Multi-part recipes (like a jerky + sauce + steak + garnish dinner) render a sticky section jump-bar, **Expand All / Collapse All** controls, and independently collapsible cards for each part, plating guide, and `things_to_try_next_time` notes (honoring `ui.default_expanded` while persisting user collapse preferences in `localStorage`).
- **Collapsed "WASTE NOTHING" Header at the End of Source Parts:** When a part defines `waste_nothing` (such as at the end of Part 1 Teriyaki Beef Jerky), it renders at the bottom of that part as a collapsed **`WASTE NOTHING`** header (`ui.default_expanded: false`). Expanding it reveals the leftover bit(s) from that part (e.g., leftover jerky marinade), safe handling/prep steps, how it feeds the upcoming part, and links to any other recipes in the catalog that reuse it.
- **Interactive Checkboxes (Local Only):** Tap ingredients as you gather/measure them and tap steps as you complete them (persisted per slug in `localStorage`, no account required).
- **Keep Screen On:** Optional toggle using the browser Screen Wake Lock API so tablets/phones do not sleep mid-cook.
- **Scale Servings (`0.5x`, `1x`, `2x`, custom):** Uses structured `quantity` and `unit` fields directly in each ingredient object—zero fragile regex guessing.
- **Inline Step Timers:** Automatically detects duration phrases in steps (e.g., `60 seconds`, `1–2 minutes`, `5–10 minutes`) and offers one-tap countdown timers.
- **Experiment Notes Callout:** Collapsible `Things to Try Next Time` card (collapsed or expanded on demand) so future adjustments stand out clearly.
- **Public Community Alterations (Open & Free-of-Charge):**
  - **Alterations Dropdown:** Every recipe page provides a dropdown listing the base recipe plus all community/personal alterations (`title`, `author`, and number of changes) visible to everyone.
  - **Inline Crossout Diffs (Color-Coded per Alteration):** Selecting an alteration renders the original words with a strikethrough (`<del>`) immediately followed by the alteration text in a distinct color (`<ins>`). Each full alteration gets its own consistent color across all ingredients and instructions it modifies—so every change within one person's alteration shares the same color, while a second person's alteration uses a different color (with an option to view one alteration or overlay all).
  - **Mandatory Open-License Consent:** Anyone can add an alteration (without login walls or fees) only after explicitly checking the required agreement that their alteration is 100% publicly available, free of charge, and unrestricted (`CC0-1.0` / Public Domain).
  - **Persistence:** Alterations work immediately in-browser (`localStorage` + JSON export for Git PRs) and can optionally sync live to everyone via a Cloudflare Pages Function (`GET/POST /api/alterations`) backed by Cloudflare D1.
- **Clean Print & Raw Export:**
  - `@media print` stylesheet expands all sections, hides UI chrome, and formats ingredients + steps cleanly onto minimal pages.
  - One-click **Download `.json`** and **Copy JSON / Markdown** buttons on every recipe.

---

## 5. Technical Stack & Zero-Cost Hosting

### Recommended Architecture: Static Site Generation (SSG)
- **Framework:** **Astro** (or **Vite + React/TypeScript**) with **Tailwind CSS**.
  - Astro ships zero unnecessary JS by default for individual recipe pages and hydrates a lightweight interactive island (React/Svelte/Solid) for the filter/sort explorer and kitchen helpers.
- **Build-Time Content Pipeline:**
  - `zod` validates every `recipes/*.json` file during `npm run build` (failing fast if any schema field is malformed), with an optional JSON Schema file (`recipe.schema.json`) for IDE autocomplete.
  - Build script emits:
    - Static HTML route per recipe (`/recipes/<slug>/`) with OpenGraph & Schema.org `Recipe` JSON-LD metadata.
    - `/recipes-index.json` (lightweight searchable/sortable index for client-side filtering).
    - `/recipes-full.json` (open public JSON dump of the whole collection).
    - `/feed.xml` (RSS/Atom feed of newly added/updated recipes).
- **Hosting & CI/CD:**
  - **Cloudflare Pages** (`openkitchen.todd0042.dev`) — free unlimited static bandwidth, edge caching, automatic HTTPS, zero server upkeep, and zero gatekeeping.
  - Optional **Cloudflare Pages Functions + D1** (`GET/POST /api/alterations`) for live, unauthenticated public submission & retrieval of community alterations (enforcing `agreed_public_free === true` server-side).
  - GitHub Actions workflow validates JSON schemas on every commit/PR and deploys to Cloudflare Pages on push to `main`.
- **Local Vision LLM Architecture (Optional Client-Side Integration):**
  - The public site remains 100% static; the "Scan Fridge / Spices / Sauces" tool lives as an optional browser-side connector where the user points to their own local OpenAI-compatible or Ollama Vision endpoint (`http://127.0.0.1:11434/v1`) and selects a multimodal model.
  - Images are compressed/resized client-side before sending to the local Vision LLM, which returns structured JSON ingredient guesses (`fridge[]`, `spices[]`, `sauces[]`) that merge into the **What's On Hand** matcher for review.
- **Privacy & Performance:**
  - Zero third-party trackers, zero ad networks, zero external font/script bloat.
  - Simplistic, professional aesthetic supporting light and dark mode (defaulting to dark mode, persisted in `localStorage`), accessible keyboard navigation, and mobile-first touch targets.

---

## 6. Implementation Phases

1. **Phase 1 — Repository & Content Standard (Current)**
   - Initialize `recipes` GitHub repository.
   - Store initial recipe as structured, collapsible JSON in `recipes/` and finalize `PLAN.md`.
2. **Phase 2 — Build Pipeline & Explorer UI**
   - Scaffold Astro + TypeScript + Tailwind project.
   - Implement Zod validation (`recipe.schema.json`) for `recipes/*.json` and generate `/recipes-index.json`.
   - Build the main browse view with full-text search, multi-facet include/exclude filters, URL query-param sync, and Grid + Sortable Table views.
3. **Phase 3 — Kitchen-Ready Recipe View, "Waste Nothing" Bridges & Exports**
   - Render collapsible multi-part recipes with Expand/Collapse All, jump navigation, collapsed **WASTE NOTHING** headers at the end of source parts, ingredient/step checkboxes, serving scaler, Wake Lock toggle, inline timers, and print CSS.
   - Build the `/waste-nothing` leftover index, raw `.json` download, `/recipes-full.json`, and `/feed.xml`.
4. **Phase 4 — "What's On Hand" Pantry Matcher & Cloudflare Deployment**
   - Build the `/pantry` ingredient-matching engine (100% match / missing 1–2 / partial match %, normalized ingredient synonyms).
   - Configure Cloudflare Pages deployment to `openkitchen.todd0042.dev` and GitHub Actions schema checks.
   - Verify Lighthouse accessibility/performance scores and mobile usability.
5. **Phase 5 — Optional Local Vision LLM Pantry Scanner**
   - Add optional Fridge, Spice Pantry, and Sauce Pantry photo uploaders on `/pantry` connected to a configurable local Vision LLM endpoint (e.g., Ollama on `127.0.0.1:11434/v1`).
   - Parse detected ingredients into editable chips with confidence indicators before running recipe matching.
