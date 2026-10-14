# Overview

Refactor the existing Trip Memories frontend navigation and trip flows to support individual trip detail pages and a dedicated My Trips listing page.

Currently, after creating a trip, the user is redirected directly to the invite-generation screen, and the invitation flow is too closely coupled to trip creation. This needs to change.

The correct behavior is:

- After creating a trip, redirect to that specific trip's detail page.
- Each trip must have its own route and load its own data.
- Invitation generation must happen from within the specific trip's detail page.
- After successfully joining a trip through an invitation, redirect to that trip's detail page.
- Add a My Trips section that lists all trips the authenticated user belongs to.

# Instructions

- Inspect the existing frontend implementation, routes, API client, authentication, and backend contracts before making changes.
- Preserve the current shadcn/ui design system, sidebar, typography, spacing, icons, and responsive behavior.
- Refactor existing components and services rather than duplicating them.
- Reuse existing authentication and API utilities.
- Do not redesign the entire application.
- Keep the scope limited to trip listing, trip details, and the related navigation flows.

# 1. Required Routes

Use the existing routing conventions where possible. The intended routes are:

- `/trips` — My Trips listing page.
- `/trips/new` — Create a trip.
- `/trips/[tripId]` — Specific trip detail page.
- `/trips/[tripId]/invite` — particular invited modal when user slects it opens 
- `/join?token=...` — Join a trip through an invitation.

Avoid creating multiple routes that serve the same purpose.

# 2. My Trips Page

Create a dedicated My Trips section accessible from the sidebar.

It should list every trip the authenticated user belongs to, including trips they created and trips they joined.

Requirements:

- Fetch trips using the existing API client.
- Show trips as responsive cards using the current shadcn/ui design system.
- Each card should display the trip name, destination and dates if available, member count if available, and creation or activity information if available.
- Make each card clickable and navigate to `/trips/[tripId]`.
- Include a prominent Create Trip action.
- Provide loading skeletons, empty states, and API error states.
- The empty state should offer a clear Create Trip action.
- Handle pagination only if the existing backend API supports it.
- Do not make one API request per trip to retrieve information already available in the listing response.
- Do not hardcode or fabricate trip data when the real API is available.

# 3. Individual Trip Detail Page

Create a dedicated page at `/trips/[tripId]`.

This page must load and display the specific trip identified by the route parameter.

Requirements:

- Validate the trip ID before making API requests.
- Fetch the trip details using the authenticated user's session.
- Display the trip name and any available destination, dates, creator, and member information.
- Show a clear action to invite members to this trip.
- Keep the layout consistent with the existing application shell.
- Provide loading, not-found, unauthorized, and server-error states.
- Prevent users from viewing trips they are not authorized to access.
- Never rely solely on frontend checks for authorization; use the existing backend authorization behavior.
- Do not fetch all trips just to locate one trip in the frontend.


# 4. Create Trip Flow

Change the existing create-trip flow.

Required behavior:

1. The user opens `/trips/new`.
2. They enter the supported trip details.
3. The frontend submits the request to the create-trip API.
4. On success, read the returned trip ID.
5. Redirect to `/trips/[tripId]`.

Do not redirect directly to invite generation.

The newly created trip's detail page should provide the option to generate an invite. Do not automatically generate an invitation unless explicitly required by the existing backend contract.

Handle validation errors, API failures, loading states, and duplicate submissions correctly.

# 5. Invite Members From a Specific Trip

Move invitation generation into the context of an individual trip.

Requirements:

- Show an Invite Members action on `/trips/[tripId]`.
- Use the current trip ID when calling the invite-generation API.
- Keep the invitation URL and copy-link interaction consistent with the existing design.
- Show expiration information when provided.
- Handle authorization errors and expired or invalid trip state.
- Never reuse a token or trip ID from another trip.
- Avoid automatically generating a new invitation every time the detail page loads.

If a dedicated invite route already exists, preserve it where appropriate, but ensure it always belongs to the selected trip.

# 6. Join Via Invite Flow

Update the existing join-via-invite behavior.

Required behavior:

1. The user opens `/join?token=...`.
2. If unauthenticated, redirect to sign-in while preserving the invite destination.
3. After authentication, continue the join flow.
4. Submit the token to the existing join API.
5. On successful joining, use the returned trip ID to redirect to `/trips/[tripId]`.
6. If the user is already a member, navigate to the same trip detail page when the backend returns an idempotent success.
7. Display clear errors for invalid, expired, revoked, or exhausted invites.

Do not redirect to the invite-generation page after joining.

Do not trust a trip ID supplied by the client to determine which trip an invite belongs to. Use the backend response.

# 7. Sidebar Navigation

Update the existing sidebar to include:

- My Trips
- Create Trip

Requirements:

- My Trips navigates to `/trips`.
- Create Trip navigates to `/trips/new`.
- Highlight the correct active navigation item.
- On `/trips/[tripId]`, avoid incorrectly highlighting Create Trip as active.
- Preserve the existing responsive sidebar and mobile navigation behavior.
- Do not add unsupported sections or unrelated navigation items.

# 8. API Integration

Inspect the actual backend contracts before connecting the frontend.

The required operations are:

- List trips for the authenticated user.
- Retrieve one trip by ID.
- Create a trip.
- Generate an invite for a specific trip.
- Join a trip via invite.

Reuse the existing API client and error-handling conventions.

If the list-trips or get-trip-by-ID endpoints please make it by following same consistent code practices.

Keep request and response types consistent with the actual API schemas.

# 9. Scope Restrictions

Implement only:

- My Trips listing page.
- Individual trip detail page.
- Correct post-creation redirect.
- Invitation generation from a specific trip.
- Correct post-join redirect.
- Sidebar navigation updates.
- Supporting frontend API methods, types, loading states, and error handling.

Do not implement photo uploads, expenses, collages, reels, new authentication mechanisms, or unrelated features.


# 10. Execution Instructions

1. Inspect the current implementation and backend API contracts.
2. Identify existing components and routes that need modification.
3. Briefly summarize the planned changes.
4. Implement the frontend changes without duplicating existing functionality.
5. Verify create-trip, trip navigation, invite generation, and join-via-invite flows.
6. Run the available type checks, lint, and production build.


Do not stop after producing a plan. Implement the requested frontend changes while preserving the existing design system and behavior.