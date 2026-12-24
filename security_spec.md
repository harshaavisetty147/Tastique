# TASTIQUE Security Specification

## Data Invariants
1. User PII (`users/{userId}`, addresses, favourites) is strictly accessible only by its owner or a verified admin.
2. Self-registered users start with `role: "customer"` and `rewardPoints: 0`. Role elevation or arbitrary point minting is rejected.
3. Restaurant creation requires signed-in owner with matching `ownerId`, and `verified: false` unless created by an admin.
4. Menu items inherit write control from their parent restaurant (`get(.../restaurants/{restaurantId}).data.ownerId == request.auth.uid`). Customers may only increment `cartAddCount` or `orderCount` by exactly `1`.
5. Orders enforce owner/restaurant/delivery-partner scoping; customers cannot mark their own orders `Delivered` or alter payment success status.
6. Reviews strictly verify via `get(.../orders/{orderId})` that the reviewer owns the order and `orderStatus == "Delivered"`.
7. All document IDs, string lengths, array sizes, and server timestamps (`request.time`) are validated.

## Adversarial Test Cases ("Dirty Dozen")
1. Self-assigning `role: "admin"` on `/users/{uid}` create -> DENIED.
2. Reading another user's `/users/{otherUid}/addresses` -> DENIED.
3. Creating a restaurant with `verified: true` as non-admin -> DENIED.
4. Adding a menu item under another owner's restaurant -> DENIED.
5. Updating `cartAddCount` by `+100` instead of `+1` -> DENIED.
6. Injecting shadow field `isHacked: true` on order create -> DENIED.
7. Creating a review for someone else's order -> DENIED.
8. Creating a review for an order still in `Placed` status -> DENIED.
9. Customer updating order status from `Placed` to `Delivered` -> DENIED.
10. Injecting oversized 2KB document ID -> DENIED.
11. Unverified email spoofing bootstrapped admin email -> DENIED.
12. Deleting a coupon as non-admin/non-owner -> DENIED.
