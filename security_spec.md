# Security Specification (CarnetCal)

## 1. Data Invariants
1. A user can only read, create, update, or delete documents inside `/users/{userId}` where `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. `UserSettings` (`/users/{userId}`) contains zero PII and enforces numeric bounds (`dailyCalorieGoal` in [500, 10000], `dailyHydrationGoalMl` in [250, 10000]).
3. `IntakeEntry` (`/users/{userId}/entries/{entryId}`) enforces strict key allowlists (`hasAll` + `hasOnly`), `userId == request.auth.uid`, `id == entryId`, valid regex patterns for `dateKey` (`^[0-9]{4}-[0-9]{2}-[0-9]{2}$`) and `timeStr` (`^[0-9]{2}:[0-9]{2}$`), bounded strings, bounded numbers (`quantity > 0 && <= 1000`, `totalWeight > 0 && <= 50000`, `kcalPer100 >= 0 && <= 950`, `totalCalories >= 0 && <= 50000`), immutable `createdAt`/`id`/`userId`, and `request.time` server timestamps.
4. `CustomCatalogItem` (`/users/{userId}/customItems/{itemId}`) enforces strict key allowlists, `userId == request.auth.uid`, `id == itemId`, bounded numeric nutrition values, immutable `createdAt`/`id`/`userId`, and `request.time` server timestamps.

## 2. The "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read/write on `/users/u1/entries/e1`.
2. Verified user `u2` attempting to read or write `/users/u1/entries/e1`.
3. Unverified email user (`email_verified: false`) attempting to write `/users/u1/entries/e1`.
4. Shadow field injection (`isAdmin: true`) on `IntakeEntry` create.
5. Shadow field injection (`extraField: 123`) on `UserSettings` update.
6. Identity spoofing (`userId: "u2"` inside `/users/u1/entries/e1`).
7. ID poisoning (`entryId` with invalid characters `../../hack` or length > 128).
8. Oversized string (`name` length 500 chars > maxLength 120).
9. Invalid `dateKey` format (`"2026/12/10"` instead of `"2026-12-10"`).
10. Out-of-bounds negative calories (`totalCalories: -100`) or invalid category (`category: "poison"`).
11. Mutating immutable `createdAt` or `userId` on `IntakeEntry` update.
12. Client-forged timestamp (`updatedAt` != `request.time`) on create or update.
