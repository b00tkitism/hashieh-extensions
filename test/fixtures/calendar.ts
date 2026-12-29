import type {
  Calendar,
  CalendarChange,
  CalendarEvent,
  CalendarInfo,
  CalendarPage,
  CalendarRange,
  Disposable,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function calendarFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: Calendar = ctx.calendar;
  const range: CalendarRange = {
    from: Date.parse("2026-03-08T05:00:00Z"),
    to: Date.parse("2026-03-09T04:00:00Z"),
  };
  let subscription: Disposable | undefined;
  const changes: CalendarChange[] = [];
  return {
    calendarSupported: () =>
      ctx.env.supports("calendar") &&
      ctx.permissions.has("calendar.read") &&
      ctx.permissions.has("settings.open"),
    async listCalendars(cursor?: string) {
      const loaded: CalendarPage<CalendarInfo> = await api.list(workspace(), {
        limit: 1,
        cursor,
        signal: new AbortController().signal,
      });
      return loaded;
    },
    async calendarEvents(calendarId?: string, cursor?: string) {
      const selection: CalendarRange = calendarId
        ? { ...range, calendarIds: [calendarId] }
        : range;
      const loaded: CalendarPage<CalendarEvent> = await api.events(
        workspace(),
        selection,
        { limit: 1, cursor },
      );
      return loaded;
    },
    watchCalendar() {
      subscription?.dispose();
      changes.length = 0;
      subscription = api.onDidChange(
        workspace(),
        range,
        (change: CalendarChange) => {
          if (changes.length < 20) changes.push(change);
        },
      );
    },
    calendarChanges: () => changes.slice(),
    stopCalendar() {
      subscription?.dispose();
      subscription = undefined;
    },
    openCalendarSettings: () =>
      api.openSettings(workspace(), { signal: new AbortController().signal }),
  };
}
