<div align="center">
  <img src="public/favicon.svg" alt="Bard Logo" width="72" height="72" />

  # Bard

  **A collaborative TTRPG worldbuilding wiki and campaign chronicle platform combining a rich WYSIWYG lore archive, database-isolated DM secrets, and granular party permissions.**

  [![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)](https://angular.dev/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
  [![Tiptap](https://img.shields.io/badge/Tiptap-3.32_WYSIWYG-18181B)](https://tiptap.dev/)
  [![Supabase](https://img.shields.io/badge/Supabase-Postgres_%7C_RLS_%7C_Storage-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
  [![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/)

  [**Live Demo**]([#](https://project-bard.vercel.app/)) · [**Report Bug**](https://github.com/LeeDevDevDev/project-bard/issues)
</div>

---

## Overview

Running a tabletop campaign usually forces Game Masters to split their notes across two incompatible places: private local vaults (like Obsidian or OneNote) that players cannot browse, or public wikis where a single careless edit risks leaking plot twists, hidden NPC allegiances, and unrevealed locations.

**Bard** bridges both workflows into a single **Tactical Folio** platform where **one interconnected wiki powers both public player lore and classified GM notes**:

1. **Dual-Layer Lore & Wiki Composer** — Tiptap WYSIWYG authoring with Obsidian-style internal linking, Wikipedia-inspired infoboxes, multi-image galleries, and owner-only drafts.
2. **Four-Tier Campaign Clearance** — Database-enforced visibility across *Public Readers*, *World Members*, *Trusted Players / Co-DMs*, and *World Owners*, plus per-page party co-editing.
3. **Creator Profiles, Permalinks & Activity Hub** — GitHub-style `@username/world-slug` URLs with automatic rename redirects, revocable invite links, creator follows, and a unified notification feed.

---

## Key Features

### Folio WYSIWYG Editor & Interconnected Wiki
- **Rich Prose & Context Menu (`folio-editor.ts`)**: Built on **Tiptap 3**, supporting structured headings (`H1`–`H3`), blockquotes, lists, and an Obsidian-inspired right-click popover to turn highlighted text into internal `#page:` wiki links, external URLs, or media blocks.
- **Structured Infoboxes & Auto-Linking**: Configure per-page portraits, captions, and custom key-value sections that support `[[Page Title]]` syntax, `[Label](url)` markdown links, and automatic title-matching against existing pages in the World.
- **Inline Image & Grid Gallery Manager**: Upload single or multiple images directly to **Supabase Storage** (`world-media`) or paste image URLs. Paragraphs containing `2+` images automatically arrange into a responsive grid gallery with in-editor reordering and click-to-zoom lightboxes.
- **Lazy-Loaded Archive & Table of Contents**: Collapsible category sidebar (`Campaign`, `Character`, `Organization`, `Location`, `Item`, `Event`, plus custom categories) backed by lightweight summary queries, on-demand batch pagination, debounced server search, and an auto-generated `H1`–`H3` Table of Contents rail.

### Dual-Layer Secrets & Granular Party Permissions
- **Public Wiki vs. Classified Secret Notes**: Author player-facing lore alongside crimson-accented Secret Notes on the exact same article—or keep an entire page private or saved as an unpublished **Draft** until the party uncovers it.
- **Collaborative Party Editing**: Allow members to create new pages world-wide, open specific pages (`allow_all_members_edit`) for shared party inventories and session logs, or grant edit access to individual `@username` members while keeping privacy, drafts, and secret layers locked to the World Owner.
- **Dual Invitation Flows**: Invite players directly by `@username` (as a *Member* or *Trusted Player*) or generate a revocable `/invite/:token` link that renders a live world preview to logged-out guests and persists across sign-up and onboarding.

### Social Discovery, Permalinks & Notifications
- **GitHub-Style Slugs & Rename Redirects**: Human-readable routes (`/worlds/:username/:worldSlug/pages/:pageSlug`) backed by PostgreSQL redirect history tables so renaming a `@username`, World, or Page title never breaks previously shared links.
- **Chronicler Profiles & Creator Follows**: Public or private `@username` profiles featuring published worlds, searchable page archives, follower/following drawers, and a dashboard Following Activity Feed.
- **Unified Notification Center**: Consolidated inbox with unread tracking and filter tabs (*All*, *Unread*, *Invites*, *Updates*) spanning direct invites, invite links, page-editor grants, new followers, and followed world updates.

---

## Security & Engineering Highlights

Rather than relying on client-side UI hiding, Bard enforces multi-tenant privacy, permissions, and URL stability at the database and state architecture layers:

- **Database-Isolated Secret Blocks (`world_page_secrets`)**: Classified notes live in a separate RLS-protected table from `world_pages`. Unauthorized readers never receive secret HTML payloads over the network, and a PostgreSQL `BEFORE` trigger (`is_rich_text_empty`) automatically marks pages private whenever their public body is empty so secret-only titles are never leaked.
- **Owner-Isolated Invite Tokens & `SECURITY INVOKER` Views**: Reusable invite tokens are isolated in `world_invite_tokens` and exposed exclusively to owners via `worlds_directory_view` (`security_invoker = true`), closing self-promotion vectors on public worlds. Sidebar trees and feeds query `world_pages_summary_view` to omit heavy HTML/`jsonb` payloads until a page is opened.
- **Atomic Role RPCs & Permission Guard Triggers**: Promoting/demoting Trusted Players (`set_world_member_role`) and removing members (`remove_world_member`) update world arrays, page clearances, and secret blocks in a single PL/pgSQL transaction, while `trg_world_pages_permissions_guard` prevents non-owner page editors from mutating privacy, draft, or permission columns.
- **Zero-Dependency DevTools Signal Store (`signal-store.ts`)**: State management (`AuthStore`, `WorldStore`, `ToastStore`) is built on a lightweight Angular Signals base class featuring selector memoization via `computed()` and automatic non-production state/action timeline inspection (`window.__BARD_STATE__` and `window.__BARD_HISTORY__`).

---

## Architecture & Tech Stack

| Layer | Technology | Highlights |
| :--- | :--- | :--- |
| **Framework** | Angular 22 + TypeScript 6 | Standalone components, custom `SignalStore`, lazy-loaded routes, custom `UrlMatcher` for legacy + GitHub-style slugs |
| **Editor & Styling** | Tiptap v3 + Tailwind CSS v4 | Custom WYSIWYG ProseMirror surface, context-menu wiki linker, "Tactical Folio" CSS token system |
| **Backend & Auth** | Supabase | PostgreSQL, Row-Level Security (RLS), `SECURITY INVOKER` views, atomic PL/pgSQL RPCs & triggers, Email + Google OAuth |
| **Media Storage** | Supabase Storage | `world-media` bucket with user-folder RLS isolation (`${auth.uid()}/...`) for infobox portraits & galleries |
| **Testing & Hosting** | Vitest + Vercel | Unit testing via Vitest; SPA routing configured via `vercel.json` |

### Project Structure

```text
project-bard/
├── public/                        # Static brand & tactile quill favicon assets
├── src/
│   ├── app/
│   │   ├── core/                  # AuthStore, Supabase client/types, ToastStore & SignalStore base
│   │   ├── features/
│   │   │   ├── auth/              # Email & Google OAuth sign-in / registration with invite persistence
│   │   │   ├── dashboard/         # Worlds hub, Following Activity Feed & World creation drawer
│   │   │   ├── notifications/     # Unified inbox for invites, editor grants, followers & updates
│   │   │   ├── onboarding/        # First-time @username & chronicler profile setup
│   │   │   ├── profile/           # Public/private @username profiles, follow drawers & settings
│   │   │   └── worlds/            # World overview, lazy category archive, Page composer, Settings & Invites
│   │   └── shared/
│   │       └── ui/                # Tiptap FolioEditor, tactile alerts, SVG icon system, toasts & user menu
│   └── environments/              # Supabase URL & publishable anon key configuration
└── supabase/
    └── migrations/                # Idempotent SQL schema, RLS policies, views, triggers & atomic RPCs
```

---

## Getting Started

### Prerequisites
- **Node.js** `v22+` and **npm** `v11+`
- A **Supabase** project (cloud or local via the [Supabase CLI](https://supabase.com/docs/guides/cli)) if hosting your own backend

### Local Setup

1. **Clone the repository and install dependencies:**
   ```bash
   git clone https://github.com/LeeDevDevDev/project-bard.git
   cd project-bard
   npm install
   ```

2. **Configure Supabase (Optional for custom backend):**
   - Run the SQL files in `supabase/migrations/` in order via the Supabase SQL Editor:
     1. `001_profiles.sql`
     2. `002_worlds_and_pages.sql`
     3. `003_world_media_storage.sql`
     4. `20261019_redirects_and_profile_privacy.sql`
     5. `20261109_views_rls_and_atomic_rpcs.sql`
   - Update `src/environments/environment.development.ts` (and `environment.ts` for production builds) with your project's URL and publishable/anon key:
     ```ts
     export const environment = {
       production: false,
       supabaseUrl: 'https://<your-project-ref>.supabase.co',
       supabaseAnonKey: '<your-supabase-publishable-key>',
     };
     ```

3. **Start the development server:**
   ```bash
   npm start
   ```
   Open `http://localhost:4200/` in your browser.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm start` | Run the local Angular dev server at `http://localhost:4200` |
| `npm run build` | Build optimized production bundle to `dist/project-bard/browser` |
| `npm run watch` | Build and watch for changes in development mode |
| `npm test` | Execute unit tests via Vitest |

---

[//]: # (## License)

[//]: # (Distributed under the **MIT License** *&#40;edit as needed&#41;*.)

---

## Author

Built by **Ronn Mico Lee** — [Portfolio](#) · [GitHub](https://github.com/LeeDevDevDev) · [LinkedIn](https://www.linkedin.com/in/rmicolee/)
