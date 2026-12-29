# Calendar availability

Use `ctx.env.supports("calendar")` on SDK 1.1.0 or later. This feature reads the current signed-in user's selected subscriptions in a connected workspace. It works in desktop, web and mobile editions. On an older host, guide the user to the app's built-in calendar view.

## Read the selected calendars and times

Request `calendar.read` to list selected calendar names and event times. The user must have current workspace read, sync and settings-read permissions. The host checks membership before each read and again before returning the page. It includes a calendar only when the user's provider account is active, its subscription is enabled and it is selected in an enabled workspace calendar. Changing users or switching servers invalidates the request.

Native providers do not supply a consistent visibility flag in the stored calendar model or GraphQL event type. All events therefore use `visibility: "busy"`. The host requests timing fields and internal IDs. Event titles, descriptions, locations, attendees, links, provider IDs, tokens, and raw provider payloads stay private. A private event from another user's subscription is excluded entirely. Cancelled occurrences are skipped.

```ts
import type {
  CalendarEvent, CalendarRange, PluginContext, WorkspaceInfo,
} from "@hashieh-ext/api";

export async function schedule(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  signal: AbortSignal,
): Promise<readonly CalendarEvent[]> {
  if (!ctx.env.supports("calendar") ||
      !ctx.permissions.has("calendar.read") ||
      ws.kind !== "cloud") return [];
  const page = await ctx.calendar.list(ws, { limit: 1, signal });
  const calendar = page.items[0];
  if (!calendar) return [];
  const range: CalendarRange = {
    from: Date.parse("2026-03-08T00:00:00-05:00"),
    to: Date.parse("2026-03-09T00:00:00-04:00"),
    calendarIds: [calendar.id],
  };
  const events: CalendarEvent[] = [];
  let cursor: string | undefined;
  do {
    const next = await ctx.calendar.events(ws, range, { cursor, signal });
    events.push(...next.items);
    cursor = next.cursor;
  } while (cursor);
  return events;
}
```

Use UTC milliseconds for `from` and `to`. The range includes its start and excludes its end. Events overlapping the range retain their actual start and end. The example uses explicit offsets across a 23-hour daylight-saving day in New York. For an all-day event, use the source `timeZone` and treat `endAt` as exclusive. An unknown source zone is `null`. Label UTC explicitly when using it as a fallback. For timed events choose the user's preferred zone and locale with `Intl.DateTimeFormat`.

A request spans up to 32 days. Omit `calendarIds` for all authorized calendars, or provide one to 64 distinct IDs from `list`. Both methods return 50 items by default, up to 100. Pass the returned `cursor` to continue with the same method, selection and range. Restart from page one on `stale` and discard earlier pages. Cursors expire on access or account changes. The extension can hold 32 recent cursors and run eight reads at a time.

The calendar service returns a range as one response. The host rejects batches larger than 8,192 native event entries and never returns a truncated page as a complete result. On `limit`, use a smaller range and deduplicate overlapping occurrences by `id`. Native calendar refresh policies still apply and a provider can take time to deliver changes.

## Observe changes and open setup

```ts
import type {
  CalendarChange, CalendarRange, Disposable,
  PluginContext, WorkspaceInfo,
} from "@hashieh-ext/api";

export function observe(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  range: CalendarRange,
  update: (change: CalendarChange) => void,
): Disposable | undefined {
  if (!ctx.env.supports("calendar") ||
      !ctx.permissions.has("calendar.read") ||
      ws.kind !== "cloud") return;
  return ctx.calendar.onDidChange(ws, range, update);
}

export async function showCalendarSettings(
  ctx: PluginContext,
  ws: WorkspaceInfo,
) {
  if (!ctx.env.supports("calendar") ||
      !ctx.permissions.has("settings.open") ||
      ws.kind !== "cloud") return;
  return ctx.calendar.openSettings(ws);
}
```

The first successful change has `status: "ready"` with `calendars` and `events` both true. Reload the affected pages on later changes. The subscription compares the authorized names and time slots. It coalesces native refreshes and rechecks after about one minute of inactivity. It sends no event content. Clear the display when the status is `"offline"`, `"permission_denied"` or `"unavailable"`. It rechecks on reconnect. Dispose it on unmount or supply an optional fourth argument `{ signal }`. At most four subscriptions may run at once. Revocation of the extension grant, a changed workspace or account, and extension shutdown stop them.

Use `openSettings` from a visible, localized button. It requires the separate `settings.open` grant and current workspace settings access. It opens the native calendar setup on desktop and desktop web. Users decide whether to connect an account or change a subscription. If another dialog is open, close it before retrying after `busy`. The mobile app has no calendar setup panel and reports `unavailable`. Opening setup does not grant calendar reads.

Local and shared public workspaces are unsupported. Direct calls can reject with `invalid`, `permission_denied`, `offline`, `timeout`, `stale` or `unavailable`. Treat these as incomplete information, clear restricted data, and retry after the user restores access or connectivity. No operation queues offline edits.
