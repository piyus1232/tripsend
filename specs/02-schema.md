# Data Model

Mirrors the shared types in `packages/types/src/index.ts`. Phase 0/1 only needs `users`, `trips`, `trip_members`, `trip_invites` — the rest lands with their respective phases.

```sql
-- Phase 0
users (id, email, name, avatar_url, created_at)

-- Phase 1
trips (id, name, start_date, end_date, cover_photo_url, created_by, created_at)
trip_members (trip_id, user_id, role [owner|member], joined_at)
trip_invites (id, trip_id, token, created_by, expires_at, created_at)

-- Phase 2
photos (id, trip_id, uploaded_by, storage_path, taken_at, is_duplicate_of, created_at)

-- Phase 3
expenses (id, trip_id, description, amount, currency, paid_by, split_type, receipt_photo_id, spent_at, created_at)
expense_participants (expense_id, user_id, share_amount)
```

Auth and `users` are managed by Supabase Auth (`auth.users`); the `users` table here is a public-schema mirror/profile row kept in sync via a trigger, which is the standard Supabase pattern for referencing user data from other tables with RLS.
