# Extension access history

On SDK 1.1, check `ctx.env.supports("access-audit")` before pointing someone to **Access history**. This feature identifies a host setting. Only the user can read or clear the entries. Extensions cannot inspect them. On an older client, direct the user to the existing permission controls and offer an update to view activity on this device.

Open [Review access](publishing.md#review-access) from the command palette or mobile tools sheet. Expand the extension and choose **Access history**. Inspecting its history does not start its code. Choose **Permissions**, **Sensitive actions**, **Destinations** or **Failures and refusals** to narrow the list. Use **Refresh history** to include more recent activity. **Show more activity** displays ten more rows at a time.

Each row shows the local time of the request, the extension’s numeric release, the operation and its last known outcome. A grant describes permission. A separate action can still fail if a workspace role changed. For example, an approved invitation followed by a refusal means the user agreed and the host could not complete the operation. A destination on a failed request means the extension tried to use it. It does not prove a connection was made.

To remove the entire history for this extension on this device and account, select **Clear history** and confirm. Clearing includes entries hidden by a filter. If another action changed the history in the meantime, refresh and check the new activity before clearing. A late reply cannot restore an entry you cleared. Clearing history leaves permissions, settings, notes and extension data unchanged. To stop future SDK access, turn off the relevant permission in **Review access**.

## What appears in the history

The following inventory names the host paths that supply the records. The same paths run in each client where the underlying operation is available.

| Host path | What the user can review | Scope of a successful outcome |
| --- | --- | --- |
| Host activation and permission prompts in `grants.ts` | Required permissions in effect when the extension starts, optional decisions, individual server approvals and permission revocations. Repeated identical activation snapshots are collapsed. | The host granted the permission at that time. The list of switches above the history is authoritative for current access. |
| Scoped note access through `scoped-notes.ts` and `scoped-notes-actions.ts` | Approval scope, requested permissions, decisions, revocations and paragraph appends. Titles, IDs and note text are excluded. | An approval lasts up to 15 minutes. A saved paragraph has reached local storage. |
| `net.ts` and AI tools that use the same network API | Web requests, socket connection attempts and host changes on redirects. Native requests record each distinct consecutive host, up to 21. Browsers expose only the requested host and any reported final redirect target. | The client received a response below HTTP 400 or a socket opened. A later body, connection or application error can occur. |
| Sign-in through `oauth.ts` | The provider host and port at authorization time. Redirect addresses, response parameters, user identifiers and credentials are omitted. | The host delivered an authorization callback. Provider consent, token exchange and later recovery after a restart are outside this event. |
| External links in `context.ts` | Attempts to open an external URL through the host, including links in rendered Markdown. Mail addresses are omitted. | The host dispatched the request. The browser or operating system may block or cancel it. |
| Sharing and membership through `confirmed-change.ts` | Publish, change public view, copy or revoke a link, change direct roles, manage invitations or membership, mention people, restore a revision or permanently delete a note. Where available, the destination is the service host. | The reviewed change returned from its commit step. Approval, cancellation, failure and refusal remain distinguishable. |
| Other reviews through `confirmed-change.ts` | Remember a folder, share chat text, approve native actions or system shortcuts, import from Readwise, retry sync, close a pane or tab, move blocks, replace text, write embeds or inline objects, change preferences or templates, copy a selection, export a board, import notes, export or print a page, or copy a note to another workspace. A cross-workspace copy includes the cloud destination host when available. | The host ran the approved operation. A dispatched print dialog does not establish that a page was printed. |
| `workspace-lifecycle.ts` and `desktop-backups.ts` | Choose, create or open a workspace, save or import a backup, or recover an archived workspace. Cloud workspace requests include the selected server if available. | Choosing and opening refer to selection and navigation dispatch. Workspace creation and backup operations report their own outcomes. |

**Requested** and **Approved** may be the last observations if the app closed or switched accounts during a request. Cancellation can stop the caller waiting after a write was already dispatched. Check the destination before trying again.

## Privacy and retention

History lives on this device in a reserved, per-extension record in the current account’s local database. A local session uses the device’s local account. Activity on public shared pages is excluded. No public SDK method exposes the history. Removing an extension and its local database removes these rows with it.

The record keeps a timestamp, a random event identifier, numeric version, fixed operation and status codes, relevant permission names, an approval flag where applicable, and canonical host names with ports. Host names themselves can identify an organization. It omits URL paths, query strings, fragments, user names in URLs, headers, credentials, response bodies, message text, note and workspace identifiers, titles, file names and paths. Error records use outcome codes instead of exception text.

The host keeps up to 100 rows per extension and account, reserving room for up to 32 permission records during heavy traffic. It deletes entries older than 30 days when that history is next read or written. There is no background retention job while the app is closed. At most 64 audit updates can be pending per account and extension in a window. An exhausted queue or storage failure can leave gaps. An open session warns when it detects missing information.

This is a user review aid. It covers the host paths above and does not monitor every read, ordinary edit, passive permission check, arbitrary browser call, or operation outside those paths. The host cannot reconstruct past activity, detect every missing entry after a restart, or verify activity from another device. Separate AI controls govern generation and model history. Treat extensions running in the app as trusted code. Local records are neither tamper-proof nor an organization-wide compliance log.
