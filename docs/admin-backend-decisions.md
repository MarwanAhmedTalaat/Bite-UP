# Admin Backend Decisions

## 1. Admin Orders: filters, counts, and PII

`GET /api/admin/dashboard/orders` is protected by `protect` and `restrictTo("admin")`.

Query validation uses the strict Zod schema `adminOrdersQuerySchema`:

- `status`: one order status value.
- `issue`: `"true"` or `"false"`. `true` selects `cancelled` and `rejected`; `false` excludes them.
- `from`, `to`: coerced dates. `from` must be earlier than or equal to `to`.
- `page`: integer, default 1, minimum 1.
- `limit`: integer, default 20, minimum 1, maximum 50.
- Unknown query fields such as `restaurantId` or `customerId` return `400` with `Invalid order filters`.

Response shape is unchanged:

```json
{
  "success": true,
  "results": 1,
  "data": {
    "orders": [],
    "pagination": { "page": 1, "limit": 20, "total": 1 },
    "counts": {
      "total": 1,
      "byStatus": {},
      "completed": 0,
      "active": 0,
      "issue": 0
    }
  }
}
```

`pagination.total` uses the active filters. `counts` is the platform-wide status summary. It is the same summary used by `GET /api/admin/dashboard/overview`, and it does not change with the order filters.

### PII decision

The admin order list intentionally omits customer PII. The order view contains `customerId` and participant `userId` values only, as internal MongoDB object ids. It does not include customer name, email, phone, or address. The `Order` model does not store these fields. This is deliberate data minimization for privacy.

No admin order detail endpoint exists. Add a separate admin-only detail endpoint only if a support workflow needs customer contact data. That endpoint must use strict parameter validation and return only the minimum required fields. Do not add PII to the list response.

## 2. Session and logout convention

Existing session endpoints:

- `GET /api/sessions` lists active sessions for the authenticated user. It never returns `refreshToken`.
- `DELETE /api/sessions/:id` revokes one active session owned by the user. It returns `204`. It returns `404` when the session is missing, revoked, expired, or owned by another user.
- `DELETE /api/sessions` revokes all active sessions for the authenticated user. It returns `200` with `data.revokedCount`.

Added a thin web logout endpoint:

- `POST /api/auth/logout` requires no access token and no body.
- When a `refreshToken` cookie exists, the route runs `csrfProtection` and revokes the matching session on a best-effort basis. Invalid or stale tokens do not cause an error.
- The controller clears the `refreshToken` and `csrfToken` cookies with path `/api/auth`.
- The response is `200` with `{ "success": true, "data": { "message": "Logged out successfully" } }`.
- Mobile clients continue to use `DELETE /api/sessions/:id` or `DELETE /api/sessions`.

The existing cookie and auth tests still pass. New controller, service, and route tests cover logout.

## 3. Settings and categories decision

No centralized platform settings endpoints exist. No centralized platform categories endpoints exist. Menu categories are per-restaurant data under the menu routes, for example `GET /api/restaurants/:restaurantId/menu/categories`. They are not a platform catalog.

Decision: do not add `GET/PATCH /api/admin/settings` now. Keep the Settings UI scope to:

- profile: `GET /api/users/profile` and `PATCH /api/users/profile`
- sessions: `GET /api/sessions`, `DELETE /api/sessions/:id`, `DELETE /api/sessions`
- read-only information

Add a settings endpoint later only when an operational flag is defined. It must use a strict Zod schema, `restrictTo("admin")`, and non-secret values only.

## 4. Verification notes

### Real MongoDB notification smoke check

Use a local or dedicated test database, not a shared database. Set `DATABASE_URL` in the shell for the check.

```bash
cd backend
DATABASE_URL="mongodb://127.0.0.1:27017/biteup_notifications_smoke" \
NOTIFICATION_TTL_DAYS=7 \
node -e '
const mongoose = require("mongoose");
const service = require("./src/modules/notification/notification.service");
(async () => {
  await mongoose.connect(process.env.DATABASE_URL);
  const recipient = new mongoose.Types.ObjectId();
  const orderId = new mongoose.Types.ObjectId();
  const created = await service.createNotification({
    recipientUserId: recipient.toString(),
    type: "order_status_changed",
    title: "Smoke test",
    message: "Order status changed",
    refType: "order",
    refId: orderId.toString()
  });
  const listed = await service.listNotifications(recipient, {});
  const read = await service.markNotificationRead(created._id.toString(), recipient);
  const all = await service.markAllNotificationsRead(recipient);
  console.log(JSON.stringify({
    createdId: created._id,
    listCount: listed.notifications.length,
    unreadCount: listed.unreadCount,
    readAt: read.readAt,
    markAll: all
  }, null, 2));
  await mongoose.connection.db.collection("notifications").deleteOne({ _id: created._id });
  await mongoose.disconnect();
})().catch(error => {
  console.error(error);
  process.exit(1);
});
'
```

To check through HTTP, start the backend with the same database, log in as a user, call the trigger action such as an order status update, then call `GET /api/notifications` with the Bearer access token. Use `PATCH /api/notifications/:id/read` and `PATCH /api/notifications/read-all` to verify the read flow.

### PORT handling test

`tests/integration/app/server.test.js` expects `app.listen` to receive a number. The server now converts `process.env.PORT` to a number. The suite passes with `PORT` unset, with `PORT=0`, and with a numeric value such as `PORT=9000`. Before this change, the suite failed when `PORT` was set because the server passed the raw string.
