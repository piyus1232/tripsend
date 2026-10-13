# Overview

Build the Trip Memories frontend for the current authentication and trip invitation flows.
I am referncing you some of images  ![alt text](<Screenshot From 2026-10-13 13-49-33.png>) , ![alt text](<Screenshot From 2026-10-13 13-49-43.png>)

but this has inconsistent icon sizes, spacing, component dimensions, typography, form layouts, and sidebar behavior. We need a consistent, polished design system using shadcn/ui components, with responsive layouts and proper interactive UX.

Use the existing screenshots as references for the current implementation and areas that need improvement. Do not simply reproduce the existing UI; improve its visual hierarchy, consistency, responsiveness, and usability.

The application uses Next.js and TypeScript. The backend is being implemented separately using Bun, Elysia, PostgreSQL, and Drizzle ORM.

# Scope

Work only on these existing flows:

1. Authentication screen with Continue with Google.
2. Create-trip form.
3. Generate invitation link.
4. Join trip through an invitation link.
5. Authentication redirect preservation for invitation links.
6. The application shell and sidebar required to support these flows.

Do not implement the complete trip dashboard, photo gallery, expense management, collage editor, reel generator, or unrelated features.

# Instructions

- Inspect the existing frontend repository before making changes.
- Identify the current routes, components, dependencies, styling system, and authentication/API integration.
- Reuse existing working functionality wherever possible.
- Refactor inconsistent UI components instead of creating duplicate implementations.
- Use shadcn/ui components consistently throughout the application.
- If shadcn/ui is already configured, use its existing configuration and component conventions.
- If it is not configured, install and configure it using the project's existing package manager and compatible versions.
- Do not replace the entire application architecture.
- Do not introduce unnecessary dependencies or unrelated abstractions.
- Preserve the existing backend API contracts and authentication flow.
- Keep the frontend responsive across desktop, tablet, and mobile browsers.
- Build real interactions, not just static visual mockups.

# 1. Design System

Establish consistent design tokens and component conventions before polishing individual pages.

## Typography

- Use a consistent font family and typography scale.
- Define clear heading, body, label, caption, and helper-text styles.
- Avoid arbitrary font sizes throughout individual components.
- Ensure readable text contrast and consistent line heights.

## Spacing

Use a consistent spacing scale based on Tailwind's standard spacing utilities.

- Keep consistent gaps between form labels and fields.
- Use predictable spacing between page headings, descriptions, and content.
- Align card padding and section spacing.
- Avoid arbitrary margins and padding that make pages feel inconsistent.
- Use consistent maximum content widths and responsive page gutters.

## Dimensions

Define consistent sizing for:

- Buttons and icon buttons.
- Form controls.
- Input heights.
- Dialog widths.
- Sidebar width.
- Page content containers.
- Avatar sizes.
- Icon sizes.
- Card padding and border radius.

Use shared component variants instead of assigning arbitrary dimensions to individual elements.

## Colors and Themes

- Preserve or improve the existing dark theme.
- Use semantic design tokens for background, foreground, card, border, muted, primary, secondary, destructive, and focus colors.
- Use CSS variables and shadcn/ui theme conventions.
- Ensure accessible contrast.
- Avoid introducing multiple unrelated accent colors.
- Keep success, warning, and error states visually consistent.

# 2. shadcn/ui Components

Use shadcn/ui as the standard component system.

Reuse or configure appropriate components such as:

- Button
- Input
- Label
- Card
- Dialog
- Sheet
- DropdownMenu
- Avatar
- Separator
- Tooltip
- Skeleton
- Alert
- Form components compatible with the existing validation setup
- Sonner or the existing toast implementation

Do not manually recreate components that already exist in the project's shadcn/ui component directory.

Use shared component variants for consistent sizes, focus states, disabled states, loading states, and interaction feedback.

# 3. Icons

Use Lucide icons consistently through the project's existing icon package.

Requirements:

- Use the same icon library throughout the application.
- Standardize icon sizes, such as 16px for compact controls and 20px for standard actions.
- Use consistent stroke width.
- Align icons with text correctly.
- Use icon-only buttons only when the action is obvious.
- Provide accessible labels or tooltips for icon-only controls.
- Avoid mixing emoji, arbitrary SVGs, and multiple icon libraries.
- Do not use icons where ordinary text would be clearer.

Create a small shared icon convention if necessary rather than repeating arbitrary icon sizing throughout the codebase.

# 4. Application Shell and Sidebar

Implement a consistent application shell for the authenticated flows.

## Desktop Sidebar

- Use a fixed or appropriately positioned sidebar with a consistent width.
- Display the application logo and name at the top.
- Provide clear navigation for the currently supported sections.
- Highlight the active navigation item.
- Use consistent icon alignment, text spacing, and item heights.
- Include a create-trip action.
- Show the authenticated user's avatar and account menu at the bottom when space allows.
- Use subtle separators and restrained borders.
- Ensure the main content area aligns correctly with the sidebar.

Do not add navigation entries for features that are not implemented.

## Sidebar Behavior

- Support collapsed and expanded states only if appropriate for the current application.
- If collapsible, use a consistent icon-only collapsed layout with tooltips.
- Preserve accessible labels and keyboard navigation.
- Avoid layout jumps when toggling the sidebar.
- Ensure the main content resizes correctly.
- Persist the collapsed preference only if the application already has a suitable persistence convention.

## Mobile Navigation

- Replace the desktop sidebar with a responsive Sheet or equivalent mobile navigation.
- Provide a clearly accessible menu button.
- Close the navigation after selecting a destination.
- Prevent the sidebar from overflowing the viewport.
- Ensure the navigation remains usable on narrow screens.

## Authentication Layout

The unauthenticated sign-in screen should not display the authenticated sidebar.

Use a separate authentication layout with a focused sign-in experience.

# 5. Authentication Screen

Polish the existing Continue with Google screen.

Requirements:

- Use a balanced, responsive layout.
- Keep the brand identity consistent with the rest of the application.
- Use a consistent card, button, typography, and spacing system.
- Keep the Google sign-in button prominent and properly sized.
- Use the official Google branding appropriately.
- Display loading, error, and cancelled-authentication states.
- Keep Terms of Service and Privacy Policy links accessible.
- Ensure the layout works on mobile without unnecessary scrolling.

Do not simulate successful Google authentication.

Preserve the existing OAuth initiation and callback behavior. If the backend integration is incomplete, keep the integration point isolated and clearly documented.

# 6. Create-Trip Screen

Refactor the existing create-trip UI into a polished form using shared shadcn/ui components.

Fields should match the existing backend contract:

- Trip name — required.
- Destination — optional only if supported.
- Start and end dates — optional only if supported.

Requirements:

- Use consistent input heights and label spacing.
- Provide clear required-field indicators.
- Show inline validation messages.
- Prevent duplicate submissions.
- Disable the submit button while submitting.
- Show clear API errors.
- Provide loading and success feedback.
- Preserve entered values when a recoverable error occurs.
- Ensure keyboard navigation and focus management work correctly.

Keep the form focused and avoid unnecessary fields.

After successful trip creation, continue to the existing invitation-generation flow.

Do not introduce unsupported backend fields.

# 7. Generate-Invite UI

Refactor the existing invite-generation interface.

Requirements:

- Clearly show which trip is being shared.
- Provide a prominent Generate Invite Link action.
- Show a loading state while generating the invitation.
- Display the resulting invite URL in a readable, selectable field.
- Provide a copy button with success and failure feedback.
- Display expiration information when provided by the backend.
- Handle permission errors and API failures clearly.
- Prevent duplicate submissions.
- Never fabricate a valid invite token.

Use a Dialog or dedicated page based on the existing routing conventions. Do not introduce multiple competing patterns for the same action.

# 8. Join-Via-Invite UI

Polish the existing invitation-joining experience.

Requirements:

- Display a clean invite screen with the trip name or preview if available.
- Provide a clear Join Trip button.
- Show loading and disabled states while joining.
- Display understandable errors for invalid, expired, revoked, or exhausted invitations.
- Handle unauthenticated users by redirecting them to sign in and preserving the invite destination.
- Return users to the invitation flow after successful authentication.
- Handle already-existing membership as an idempotent success if supported by the backend.
- Navigate to the appropriate destination after successful joining.

Do not invent an invite-preview endpoint if the backend does not provide one.

Never trust frontend-supplied permissions or trip IDs to determine invite validity.

# 9. Interactive UX

Every visible interactive element must have a defined behavior.

Implement:

- Button hover, focus, active, disabled, and loading states.
- Form validation and submission feedback.
- Copy-to-clipboard feedback.
- Dialog open and close behavior.
- Escape-key and outside-click behavior where appropriate.
- Accessible keyboard navigation.
- Toasts for appropriate transient feedback.
- Clear inline errors for field-specific problems.
- Skeletons or loading indicators where necessary.
- Empty and error states for any existing data-dependent sections.

Avoid excessive animations, unnecessary confirmation dialogs, and noisy notifications.

Respect reduced-motion preferences.

# 10. Responsive Layout

Validate the UI at mobile, tablet, and desktop widths.

- Avoid horizontal overflow.
- Ensure forms remain readable on narrow screens.
- Keep buttons comfortably touchable.
- Make dialogs fit within the viewport.
- Ensure the sidebar and mobile navigation behave correctly.
- Keep headings and content aligned consistently.
- Ensure the sign-in page remains balanced at different viewport sizes.

Do not simply scale down the desktop layout; adapt the structure when necessary.

# 11. Code Organization

Follow the existing project structure.

Separate responsibilities sensibly into:

- Shared UI components.
- Application shell and navigation.
- Authentication components.
- Create-trip components.
- Invite-generation components.
- Join-via-invite components.
- API client and authentication services.
- Shared types and validation schemas.

Avoid putting all screens into a single large component.

Do not create unnecessary abstractions for trivial components. Reuse shared components where they genuinely improve consistency.

# 12. Backend Integration

Preserve the existing API and authentication integration.

The relevant operations are:

- Google OAuth initiation and callback.
- Create trip.
- Generate invite.
- Join via invite.

Inspect the actual endpoint paths, request schemas, response schemas, and error conventions before connecting components.

- Keep API calls centralized.
- Use environment variables for API base URLs.
- Do not hardcode production URLs.
- Do not store authentication tokens in localStorage.
- Do not mix mock and real API behavior silently.
- Clearly isolate mock services if the backend is not ready.
- Do not create backend routes or database migrations as part of this task.

# 13. Quality Checks

After implementation:

- Run the existing type checks.
- Run linting.
- Run the production build.
- Fix errors introduced by your changes.
- Verify authentication, create-trip, invite-generation, and invite-joining flows.
- Verify responsive sidebar behavior.
- Check that all buttons and dialogs work.
- Check loading, error, and success states.
- Check direct navigation and refresh on supported routes.

Do not claim checks passed if they were not run.

# Scope Restrictions

Only improve the existing frontend for:

1. Authentication.
2. Create trip.
3. Generate invite.
4. Join via invite.
5. Supporting layouts, sidebar, shared components, and interaction states.

Do not implement the full trips dashboard, photo gallery, expenses, settlements, uploads, collages, reels, subscriptions, or React Native.

Do not modify backend code.

# Execution Instructions

1. Inspect the existing repository and screenshots.
2. Identify inconsistent components, spacing, dimensions, icon usage, and sidebar behavior.
3. Briefly state the intended changes.
4. Implement the refactor using consistent shadcn/ui components and design tokens.
5. Preserve existing functionality and API contracts.
6. Run the available quality checks.
7. Summarize the files changed, improvements made, and verification results.

The objective is a cohesive, polished frontend with consistent sizing, spacing, icons, components, and responsive navigation—not merely a visual redesign of individual pages.