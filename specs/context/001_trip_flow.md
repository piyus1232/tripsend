# Overview

Implement the backend for the trip creation and invitation system with three flows:

- `create-trip`
- `generate-invite`
- `join-via-invite`

Follow production-grade practices for database relationships, query performance, security, validation, transaction handling, and edge cases.

# Instructions

- Inspect the existing backend structure, Drizzle schema, authentication, routes, services, migrations, and tests before making changes.
- Follow existing project conventions and reuse existing utilities and dependencies.
- Backend only. Do not modify frontend code or implement unrelated features.
- Implement the complete functionality, not just a plan.
- Keep route handlers thin and put business logic in service functions.
- Use Elysia's `t` validation for request parameters and bodies if that matches the existing project.
- Use Drizzle ORM and PostgreSQL with proper foreign keys, constraints, and indexes.
- Infer database types using Drizzle models (`$inferSelect` and `$inferInsert`) instead of duplicating database types manually.
- Add migrations and focused tests.
- Avoid unnecessary dependencies, abstractions, microservices, or refactoring.

# Database Design

## Users

Reuse the existing user model. Do not duplicate or unnecessarily modify it.

## Trips

Include fields appropriate to the existing schema, such as:

- `id`
- `name`
- `status`, if required by the existing design
- `createdByUserId` — foreign key to users
- `createdAt`
- `updatedAt`

The creator must automatically become a member of the trip.

## Trip Members

Use a separate membership table with:

- `id`
- `tripId` — foreign key to trips
- `userId` — foreign key to users
- `role` or `permissions`
- `createdAt`

Requirements:

- A trip has many members.
- A user can belong to many trips.
- Add a unique constraint on `(tripId, userId)` to prevent duplicate memberships.
- Use appropriate indexes for membership lookups.
- Assign the creator an owner/admin role and joining users a default member role.

## Trip Invites

Include fields such as:

- `id`
- `tripId` — foreign key to trips
- `createdByUserId` — foreign key to users
- `tokenHash`
- `expiresAt`
- `revokedAt`
- `maxUses`, if usage limits are supported
- `usesCount`
- `createdAt`

Requirements:

- Generate cryptographically secure, unpredictable tokens.
- Store only a hash of each token, never the raw token.
- Add a unique index on `tokenHash`.
- Validate expiration, revocation, and usage limits.
- Never expose token hashes in API responses or logs.

Reuse existing tables and naming conventions where applicable.

# API Flows

## 1. Create Trip

- Require authentication.
- Validate and normalize the trip name.
- Insert the trip and creator membership in a single database transaction.
- Roll back both operations if either fails.
- Return the created trip and membership information.

## 2. Generate Invite

- Require authentication.
- Validate the trip ID.
- Verify that the trip exists and the requester has permission to invite members.
- Generate a secure random token and store only its hash.
- Apply a configurable expiration policy.
- Return the raw invite token only when the invite is created.
- Do not automatically generate invites during trip creation.

## 3. Join Via Invite

- Require authentication.
- Accept and validate the invite token.
- Hash the token and find the corresponding invite using its unique index.
- Validate that the invite exists, is not expired or revoked, and has remaining uses.
- Derive the trip ID from the invite record, not from client input.
- Add the authenticated user as a member with default permissions.
- Use a transaction to create the membership and consume an invite use atomically.
- If the user is already a member, return an idempotent success without creating another membership or consuming another use.
- Prevent concurrent requests from exceeding invite usage limits or creating duplicate memberships.

# Performance and Database Requirements

- Use indexed lookups for trip IDs, invite token hashes, and membership checks.
- Add foreign keys, unique constraints, and check constraints wherever appropriate.
- Avoid fetching entire tables and filtering in application code.
- Avoid N+1 queries.
- Select only the columns required by each operation.
- Target predictable indexed database operations; do not claim guaranteed O(1) database performance.
- Use `Promise.all` only for independent operations that can safely run concurrently.
- Do not parallelize dependent writes or operations sharing a transaction connection.
- Use PostgreSQL transactions, row locking, or atomic conditional updates where necessary for concurrency safety.

# Validation and Error Handling

- Validate all request bodies and parameters.
- Reuse the existing authentication middleware and error-handling conventions.
- Never trust a client-supplied `userId`; derive the user from authentication.
- Prevent privilege escalation through request fields.
- Return consistent client-safe error responses.
- Never expose SQL errors, stack traces, raw invite tokens in logs, or internal implementation details.
- Handle missing trips, invalid input, unauthorized requests, invalid invites, expired invites, revoked invites, exhausted usage limits, and duplicate membership attempts.

# Testing

Add tests for:

- Successful trip creation and creator membership.
- Transaction rollback when creator membership creation fails.
- Successful invite generation and token secrecy.
- Successful joining with the correct default role.
- Invalid, expired, revoked, and exhausted invites.
- Idempotent repeated joins.
- Unauthenticated and unauthorized requests.
- Duplicate membership prevention.
- Concurrent joins and invite usage-limit races.
- Validation failures and safe error responses.

Use integration tests for database transactions and concurrency wherever possible. Do not claim concurrency safety based only on mocked unit tests.

# Migrations

- Inspect existing Drizzle migrations and conventions.
- Create the required migration for schema changes.
- Do not use destructive schema changes or delete existing data.
- Do not rely on `drizzle-kit push` as the production migration strategy.

# Scope Restrictions

Implement only:

1. Create trip.
2. Generate invite.
3. Join via invite.
4. Required database schema, migrations, authorization, validation, service logic, and tests.

Do not implement frontend/UI, trip editing or deletion, trip listing, media uploads, expenses, settlements, collages, reels, notifications, or unrelated functionality. Add supporting functionality only when strictly required by these three flows.

# Execution

1. Inspect the repository and existing conventions.
2. Briefly summarize the intended changes.
3. Implement the complete backend functionality.
4. Add migrations and tests.
5. Run the available type checks, lint, tests, and migration validation.
6. Report the changed files, endpoints, migration steps, test results, and any assumptions.

After building complete flow write it under features folder 