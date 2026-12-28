# Local pickup scheduling walkthrough

The scheduler uses the existing MongoDB connection. It needs no new service or environment variable. MongoDB must support the transactions already used by Phoneify's assignment workflow (an Atlas replica set does).

1. Start the backend with `node backend/src/server.js` from the repository root, then start the frontend with `npm run dev` from `frontend/`. Use the existing local environment configuration described in `README.md`; do not put credentials in frontend `VITE_*` settings.
2. Sign in as admin. Add two or more executives under **Executives Management**. Their existing onboarding email is sent through Phoneify's configured email service. The API reports `onboardingEmailSent` so a failed email is not described as sent.
3. Open **Pickup Schedule**. Set the single daily task limit, choose a day, and mark the executives **On duty**. Repeat for tomorrow if you want customers to see tomorrow's available capacity. The meter counts scheduled pickups and deliveries; completed visits still consume that day's limit.
4. Sign in as a customer and submit a trade-in. The customer sees a day, not a promised arrival hour. An eligible on-duty executive receives the pickup task automatically; ties go to the least recently assigned executive. The customer, executive, and admin receive assignment email when configured.
5. Fill a day to its limit and submit another request. It remains **awaiting scheduling review**; nothing is falsely confirmed. Open **Pickup Schedule** to inspect the waiting queue, mark an order urgent with a reason, add on-duty capacity, and choose **Assign waiting**. Urgent requests run first, then creation time. After agreeing with the customer, admin can move a waiting request to another day and record why.
6. On **Orders Management**, use **Change** to reassign before work starts. Choose a service day and an on-duty executive with available capacity. Purchase delivery assignments also need a service day, so both task types use the same meter.
7. As a customer, request another pickup day. The backend reserves the new day and releases the old unstarted reservation in one transaction. If no place is available, the original assignment remains. Cancellation releases an unstarted place once; a started or completed task keeps its daily place.
8. Before starting an assigned pickup, an executive can choose **Unavailable on this day** and give a reason. Their duty switch turns off for that day, that unstarted pickup returns to the queue, and admin receives an alert to review their other tasks. Once work has started, the executive contacts admin for an exception rather than silently releasing capacity.
9. On the executive screen, continue the existing pickup, inspection, condition comparison, and admin offer flow. Arrival time is coordinated by staff within 8 AM–8 PM IST; it is not automatically calculated from distance.

## Rules and compatibility

- Dates and the six-hour same-day preparation lead are evaluated in Asia/Kolkata. Customers can request one of the next seven days. A request too late for today begins with tomorrow.
- Admin may change the daily limit from 1 to 20. Existing assignments remain valid if the limit is lowered; new bookings stop until a day has free capacity.
- Admin must explicitly mark each executive on duty for each day. An inactive executive is excluded.
- Open tasks created before this feature have no service day. The schedule board flags their executive, and automatic booking excludes that executive until those tasks are completed or reassigned by admin. Newly added executives have no legacy tasks.
- Email delivery is attempted after assignment commits. The saved task is the source of truth if email delivery fails. Assignment and the admin board remain available in-app.
- No PIN-code, route-distance, or shortest-travel-time claim is made. Global workload and the daily roster are the allocation inputs.

Verification: `npm test` at the repository root uses mocked persistence and does not contact production services. Run `npm run build` in `frontend/` for the UI build. Local end-to-end testing with email requires your already configured email transport; the test suite itself does not send live mail.
