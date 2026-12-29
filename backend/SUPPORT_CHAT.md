# Order support chat

Customer and admin support conversations use the existing MongoDB connection. One
open conversation is allowed per order; after an admin closes it, the customer
can start another. Purchase and trade-in orders, including pending trade-ins,
are eligible. Order status changes do not close support conversations.

## API and live updates

All routes under `/api/support` require a JWT. Customers can open and list only
their own order conversations; admins can list and close chats; executives have
no access. `POST /conversations` opens or returns an open chat. The remaining
routes are `GET /conversations`, `GET /conversations/:id`,
`GET /conversations/:id/messages`, `POST /conversations/:id/messages`, and
`POST /conversations/:id/close`. Message pages use `createdAt|_id` cursors.
Clients supply a stable `clientMessageId` when sending so a retry returns the
stored message.

Authenticated Server-Sent Events at `GET /conversations/:id/events` and
`GET /events/inbox` signal changes. Events contain only a conversation ID;
clients fetch messages through REST on each event and after reconnecting.
The stream uses a bearer header through `fetch`. This runs in the existing
single Render API process without Redis. If the API scales to multiple web
instances, add a shared fan-out mechanism before relying on cross-instance
notifications. MongoDB remains the source of truth either way.

Each API process allows up to five live connections per user and 1,000 total.
Slow readers are disconnected when a write applies backpressure. Clients retry
and fetch missed messages through REST. These limits are per process.

MongoDB transactions serialize message sending and closure through a shared
conditional update of the open conversation. Atlas must support transactions.
The API explicitly creates the support indexes at startup, including the
unique partial index for one open conversation per order.

## Retention

An admin closure sets `purgeAt` to 30 days later. The API refuses to return
messages at or after that time even if cleanup is delayed. The existing Render
worker scans expired closed conversations, deletes messages in batches, and
marks the purge complete. Failed passes retry; deleting messages twice is safe.
The closed conversation keeps only status, category, order/customer references,
timestamps, and a short resolution summary. No summary-deletion job is
implemented, as requested; its separate retention policy remains undecided.

There are no file attachments, calling, typing indicators, or read receipts in
this version. ARIA remains a separate feature.
