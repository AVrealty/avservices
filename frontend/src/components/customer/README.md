# Customer components

`ServiceRequestForm.tsx` collects the issue category/details and address. `MediaAttachments.tsx` handles local image/video selection, previews, validation, and removal. These components do not upload files or create a ticket; submission requires an authenticated customer flow backed by the server.

`LocationPicker.tsx` collects a required property pin, with optional device location and manual coordinate entry. `LocationMap.tsx` is the lazy-loaded Leaflet/OpenStreetMap adapter; it owns map/marker setup and cleanup. Tile configuration lives in `src/config/map.ts`. Location and attachments stay in the in-memory draft during internal account navigation. Keep attribution visible, request device location only on user action, and do not silently replace the customer's typed address or select city/office centers as their property.

This folder does not create a route or grant access. Backend authorization must enforce role permissions. Current public pages remain in `pages/public`; shared login and registration remain in `pages/auth`.
