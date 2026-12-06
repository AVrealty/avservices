# AV Services

Home repair and maintenance website for American Veterans Realty Group. The platform supports customers, technicians, staff service operations, and administrative account management. See [AI_DEVELOPMENT_RULES.md](AI_DEVELOPMENT_RULES.md) for development rules.

## Stack

- Frontend: React 19, TypeScript, Vite, React Router.
- Styling: Tailwind CSS 4 through the official `@tailwindcss/vite` plugin. Components use utility classes for layout, responsive behavior, spacing, typography, colors, and interactive states.
- Backend: Express + TypeScript, Neon PostgreSQL, Drizzle ORM, Nodemailer, Google OIDC, and HTTP-only opaque sessions.
- Tests: Vitest, Supertest, React Testing Library, and jsdom. Auth tests use an in-memory repository and mocked external services, with no schema creation.

## Phase 1 authentication

Email/password and Google signup/login, email verification, logout, session restoration, and four role dashboards are implemented. Technicians remain `unverified`; the professional verification process awaits the client meeting. See [backend/README.md](backend/README.md) for API and database setup.

## Local development

Use Node.js 24 LTS (the Vite dependencies require Node 20.19+ or 22.12+).

```sh
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite uses a strict port so it reports an occupied port instead of silently moving elsewhere. The site remains local and is marked `noindex`.

```sh
npm run lint
npm run build
npm run preview
```

Production files are written to `frontend/dist`. Preview runs at `http://localhost:4173`. Production static hosting must rewrite non-file URLs, such as `/services` or `/register`, to `index.html` for React Router. Page titles/descriptions and hash scrolling update on client navigation.

`npm test` runs auth/dashboard behavior, service-request media validation, map/location selection, and account-handoff tests. Run it along with build and lint when changing these flows. Start the backend separately; Vite proxies `/api` to port 4000.

## Frontend structure

```text
frontend/
  index.html
  vite.config.ts
  vitest.config.ts
  src/
    main.tsx                  React entry point and BrowserRouter
    App.tsx                   routes, metadata, and shared shell
    assets/
      images/                 logos, Google icon, and repair/home photography
      fonts/                  Outfit variable font and license
    components/
      layout/                 Navbar.tsx, Footer.tsx
      common/                 Container, ButtonLink, TextLink, SectionLabel, Icon
      public/                 PageHeading.tsx, ServiceBanner.tsx
      auth/                   AuthLayout.tsx, AuthForm.tsx
      customer/               ServiceRequestForm, MediaAttachments,
                              LocationPicker, LocationMap
      technician/             reserved for technician-only components
      staff/                  reserved for staff-only components
      admin/                  reserved for admin-only components
    pages/
      public/                 HomePage, ServicesPage, HowItWorksPage,
                              AboutPage, ContactPage
      auth/                   LoginPage, RegisterPage, VerifyEmailPage,
                              GoogleCompletePage
      common/                 NotFoundPage.tsx
      customer/               RequestServicePage, CustomerDashboardPage
      technician/             TechnicianDashboardPage
      staff/                  StaffDashboardPage
      admin/                  AdminDashboardPage
    services/auth.ts          typed auth API client; no browser token storage
    content/site.ts           business contacts, cities, services, process copy
    config/map.ts             OpenStreetMap tiles and initial map viewport
    types/serviceRequest.ts   request draft, coordinates, attachment types
    utils/                    request/auth flow, media and location validation
    styles/index.css          Tailwind import, theme, font, and base rules
```

Use Tailwind utilities in TSX as the primary styling system. Reuse the individually named components in `components/common`; `ui.tsx` has been removed. Keep standalone CSS limited to font loading, `@theme` tokens, and essential base/accessibility rules. Leaflet's vendor CSS is imported only by the lazy-loaded map component. Use complete literal Tailwind classes so the compiler can discover them.

### Naming and placement

- React component files use PascalCase and match the component name: `Navbar.tsx`, `Footer.tsx`, `AuthForm.tsx`. Shared components use named exports; page components use default exports.
- Folder names use lowercase. Public website pages belong in `pages/public`; shared login and registration belong in `pages/auth`. A page should not be placed under a role just because that role can visit it.
- Put role-specific pages under `customer`, `technician`, `staff`, or `admin`. Their dashboards use shared session-restoration UI; backend role checks independently enforce access.
- Use lowercase kebab-case for image files. Import images directly so Vite manages their URLs and production hashes. Avoid hardcoded `/images/...` strings.

```tsx
import brandLogo from "@/assets/images/avrg-logo.png";
import { ButtonLink } from "@/components/common/ButtonLink";
import { Navbar } from "@/components/layout/Navbar";
```

The hamburger menu appears below `lg` (1024px). Fixed bottom navigation appears below `md` (768px), with safe-area padding and footer clearance. Escape closes the menu and restores focus. The home service grid uses one, two, or three columns at base, `sm`, and `lg` breakpoints.

## Current behavior

The seven original pages plus `/request-service` are available. “Request a service” actions open the issue-reporting form; Contact retains telephone/email actions and an online-report link. Confirmed service cities are San Antonio, Round Rock, and Killeen, with address-specific availability handled by the team.

### Service request flow

- The form uses the ten predefined service categories, issue details, street address, city, ZIP code, a required property-location pin, optional timing, and optional image/video attachments.
- Guests can prepare a draft, but the main action requires customer registration or login before submission. This routes to the existing auth UI with a fixed `/request-service` return target. Registration in this flow is for a Customer account; general public registration still offers Customer and Technician.
- `App.tsx` holds the request draft in React memory, so fields/files survive internal navigation. Draft contents are not stored or submitted. Refreshing, closing the page, or external Google navigation clears it; the auth UI warns before Google navigation from the request flow.
- Media supports JPG/JPEG, PNG, WebP, GIF, MP4, MOV, and WebM. Frontend safeguards allow six attachments, 10 MB per image, 50 MB per video, and 100 MB total. Unsupported, empty, duplicate, or oversized files show errors. Local previews can be removed; blob URLs are revoked on removal/unmount.
- These are client-side intake safeguards, not a production upload service. Authentication and role dashboards now exist; request uploads, ticket creation, and persistence across external redirects remain deferred. The current form never creates a ticket or claims submission success.

Public registration offers Customer and Technician only. Email/password signup requires the emailed 8-character code, which expires after 10 minutes and is entered with the account email on `/verify-email`. Google signup/login uses Google's validated verified-email claim, skips emailed codes, and opens the stored-role dashboard directly. Google identities are not auto-linked by matching email. Protected dashboards restore sessions and show role-specific workspaces. Technician professional verification remains separate. Admins can create staff and resend pending credentials through Account management; staff skip email verification and must replace their emailed temporary password before accessing work. Passwords use a 12–128 character policy. The operator CLI remains available, including admin bootstrap. No credentials or session tokens are stored in localStorage/sessionStorage.

### OpenStreetMap location picker

- `LocationPicker.tsx` provides click/tap selection, a draggable pin, optional device location, and manual latitude/longitude entry. City shortcuts only center the map; they never select a property. The address is still entered separately; no address lookup or reverse geocoding is used.
- Latitude/longitude must be valid before continuing to registration. Coordinates and optional device-reported accuracy stay in the same memory-only draft as the issue and attachments. The device may return an approximate location; customers can adjust the pin. Device location is requested only after clicking **Use my location**, and requires browser permission and a secure context (HTTPS or localhost).
- `LocationMap.tsx` loads Leaflet and its vendor CSS on demand. The default basemap is `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, with visible OpenStreetMap attribution. Map tiles are fetched from the provider; address text, issue details, and attachments are not sent to a geocoder or tile service by the form.
- The public tile URL can be configured with `VITE_OSM_TILE_URL` in `frontend/.env.local` (restart Vite after changes). Keep the default for local development. If changing providers, also update attribution and zoom limits in `src/config/map.ts` to match their requirements. Vite variables are public; do not put private credentials in them.
- Before public launch, review the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and select hosting appropriate for expected traffic. Preserve attribution, normal browser referrers/caching, and avoid tile prefetching or offline downloads. The implementation does not use the public Nominatim geocoder.

## Assets

- Outfit is bundled locally in `src/assets/fonts`, with its SIL Open Font License. It supports weights 100–900 and needs no external font request. Monospace labels use system monospace fonts.
- Brand logos came from the supplied local reference; confirm public-use approval with the business.
- Images are stored in `src/assets/images`, including the logos and Google icon. The favicon also uses this asset directory through Vite's HTML processing.
- The user-supplied repair image is named `kitchen-cabinet-hinge-repair.png` and appears on Home and About. It is not presented as evidence of an actual employee or completed job. Add genuine reviews, job photos, and verified credentials only when supplied.
- The interior image on auth pages is representative photography: [source](https://images.unsplash.com/photo-1600210492486-724fe5c67fb0). The unused exterior asset's [source](https://images.unsplash.com/photo-1600596542815-ffad4c1539a9) is retained for attribution. Neither establishes a company property or service location.
- The bundled Google icon comes from [Google Identity branding assets](https://developers.google.com/identity/branding-guidelines).
#   c l i e n t w o r k  
 #   a v s e r v i c e s  
 