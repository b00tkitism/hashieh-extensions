# Record notifications

A signed-in user chooses which record changes to follow and approves the channels in the host review. A follow subscription always includes the native inbox. The user can also choose desktop alerts, mobile alerts and email. Changing channels requires fresh approval. Muting or removing a subscription withdraws its tickets from that user's inbox and stops further deliveries for that revision.

The server checks the event actor's authority to notify and the recipient's access. An extension cannot supply an arbitrary recipient, a subject, a link or a message body. The account-level inbox and its read controls belong to AFFiNE. The extension sees the status of its own authorized deliveries through the record delivery API.

## Reviewing an alert

Open **Notifications** in the desktop sidebar or the mobile home header. **Record activity** shows the unread count, times and controls for up to eight notices per page. **More activity** opens older entries. Read status follows the signed-in account across devices. Use **Mark as read** or **Mark as unread** on the individual notice. When both sections are present, **Delete other notifications** acts on the comment and invitation list only.

Inbox previews, foreground alerts and email omit workspace names, extension names, record identifiers, titles, actors, values and attachments. A change signal asks the signed-in client to refresh. It carries no message or count. The record count and preview list remain in memory.

Choose **Open record** to see a read-only snapshot of current fields in the inbox. The host checks access, starts permission listeners and checks again before displaying it. The displayed extension ID, type, record ID and values come from the authorized record. Text is inert. The inbox never fetches a file or follows a reference on its own. Use **Close record** to clear the snapshot. On desktop, use the arrow keys to reach record controls, Tab or Shift+Tab to move between inbox controls and Enter or Space to activate one. Escape closes the menu.

The host clears details on account or workspace changes, disconnection, permission changes and backgrounding. A snapshot expires within a minute or sooner if a temporary role or the ticket expires. The client subtracts request time from the server's remaining lifetime. Reopen for current values. Missing or unavailable records yield no cached preview. Failed page loads retry while the app stays visible, with delays increasing from one second to a minute. Restore connectivity and retry to refresh sooner. A removed row or revoked subscription can disappear from the list altogether.

## What delivery means

| Channel | Confirmation and limits |
| --- | --- |
| Inbox | The server commits one account ticket per eligible event. Tickets last up to 30 days. Opening the row and changing read state require fresh authorization. |
| Desktop | A visible desktop client, including desktop web, claims a generic in-app alert for the account. |
| Mobile | A visible mobile client claims the mobile alert separately. Both mobile web and the Android app use the in-app surface. |
| Push | The browser can wake a service worker after the app tab closes. Each registered device can claim a generic notification while signed in. |
| Email | The native mail queue accepts a generic message for the account's verified address. It rechecks current authorization and address immediately before each transport attempt. |

Desktop and mobile are foreground channels. Their alerts require no operating-system permission. Overlapping foreground clients share one claim per event, recipient and channel. A client spaces alerts at least five seconds apart during a burst. On mobile, tap the alert to dismiss it or let it close after 4.5 seconds. A claim records dispatch to a foreground client. It cannot prove the user saw the alert if the connection closed after the claim. The inbox remains the durable way to catch up. Read tickets are ineligible for pending alerts or email. Marking a ticket unread does not recreate a completed delivery.

An alert or email must be eligible within one day of the event. Email also needs a configured server mail transport, a registered and enabled account with a verified address and room under the existing collaboration mail quota. The queue uses one deduplication key per ticket, up to four attempts and a one-day ceiling. A temporary authorization outage can retry. Lost authorization, a changed address or a read ticket stops a pending send. The native email template is fixed and currently in English. Its instructions point to Notifications in AFFiNE.

A queued receipt indicates admission to the mail queue. A sent email receipt means the transport accepted the message. This server has no provider bounce callbacks. Inbox placement and reading an email cannot be confirmed. A crash between transport acceptance and persistence can leave an ambiguous attempt. A receipt failure alone does not resend a committed message. A worker checks up to 32 missing receipts per maintenance pass against terminal entries in the native mail ledger. This includes interruptions between native enqueue and recording a queued status. Matching account, workspace, ticket and deduplication key are mandatory. Permission changes and native account cancellation result in revoked receipts. Operational errors, quota failures and transport rejection produce failed receipts when a queued send reaches such a terminal state.

## Background web push

Use [browser consent and a push follow](record-delivery.md#enable-a-browser-for-push) on a secure web client served from its authenticated server origin. Browser and OS settings determine background availability. The native Android and Electron shells, embedded pages, local workspaces and cross-origin servers do not support this channel. Foreground alerts and inbox delivery remain independent.

One account can register four browser sessions. Pending notifications bind to the devices registered when a ticket was issued. A changed browser subscription must match its prior endpoint and session to retain consent. Signing out or losing the session invalidates delivery. A provider expiry or a changed application key can require another approved enable request. A browser registration owned by another session cannot be replaced this way.

The provider receives an empty wake with a 60-second lifetime. The worker asks the signed-in origin for one eligible unread notice, rechecking current access, device ownership and subscription. It displays only the app name. Clicking focuses the app or opens its root. A duplicate wake cannot claim the same notice again on that device. A sent receipt indicates transport acceptance. It cannot establish display or reading. No delivered alert can be withdrawn by a later permission change.

To opt in as an operator, apply the push migration, keep the same AFFiNE encryption key on the server and worker, and point `AFFINE_RECORD_PUSH_FILE` on both at a private absolute path outside static files. Use a regular file owned by root or the service account, mode 0600, with no links. The UTF-8 JSON object may be up to 16 KiB. It contains `version` 1, `contact` as a valid email address, `privateKey` as a P-256 PKCS8 PEM string and `providers` as 1–16 approved HTTPS endpoint prefixes ending in a slash. Each endpoint adds one token to its prefix. Queries, redirects, private addresses and unapproved destinations are rejected. Keep this file and the encryption key out of client builds and logs. Endpoint URLs are encrypted in PostgreSQL. Remove the profile on both processes to disable transport.

## Verification and recovery

The native service tests exercise account changes, elapsed lifetimes, failed reauthorization and desktop and mobile foreground delivery. Backend notice tests run the mail queue with a stub sender and synthetic quota responses. They do not contact an SMTP service. The browser and app checks use a synthetic record, inspect its generic preview, open it and toggle read state through the native inbox.

Run `QA_DISPOSABLE=1 node test/integration/record-push-worker.mjs ../affine` in the SDK checkout with full Playwright Chromium installed in the host checkout. The loopback check closes the app tab and tests a real Chromium service worker, notification and duplicate suppression using synthetic push events and a simulated claim server. The server gateway cases matching `record push*` use real PostgreSQL and a simulated transport. These checks do not verify a physical device or a live provider.

Keep extension notices, routes, channel attempts, browser sessions, push devices and native mail deliveries together in database backups. Stop delivery and mail workers before restoring. Recheck the current enrollment, policies, account state and transport credentials before resuming. Reconcile any uncertain transport attempt against the native delivery ledger before authorizing a replacement. A restored queue cannot retract mail already accepted by a provider.
