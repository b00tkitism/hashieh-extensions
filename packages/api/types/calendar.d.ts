import type { Disposable, Workspace } from "./common.js";

export interface CalendarInfo {
  /** Internal subscription ID, scoped to this workspace and account. */
  id: string;
  name: string | null;
  /** IANA time zone, or null when the provider did not supply a valid zone. */
  timeZone: string | null;
}

export interface CalendarEvent {
  /** Internal occurrence ID. No provider identifier or event content. */
  id: string;
  calendarId: string;
  /** UTC milliseconds since epoch. End is exclusive. */
  startAt: number;
  endAt: number;
  allDay: boolean;
  timeZone: string | null;
  /** Native events lack an authoritative privacy flag. Only times are exposed. */
  visibility: "busy";
}

export interface CalendarRange {
  /** Half-open interval in UTC milliseconds, at most 32 days. */
  from: number;
  to: number;
  /** Defaults to the authorized calendars selected for this workspace. */
  calendarIds?: readonly string[];
}

export interface CalendarPage<T> {
  items: readonly T[];
  /** Continue with the same range. A changed result requires a fresh first page. */
  cursor?: string;
}

export interface CalendarChange {
  status: "ready" | "permission_denied" | "offline" | "unavailable";
  /** True when the authorized subscription list changed or on first delivery. */
  calendars: boolean;
  /** True when the selected range changed or on first delivery. */
  events: boolean;
}

type CalendarOptions = { signal?: AbortSignal };
type CalendarPageOptions = CalendarOptions & {
  cursor?: string;
  limit?: number;
};

/** Feature calendar. Calendar reads require calendar.read. Opening setup
 * requires settings.open and leaves the choice of changes to the user. */
export interface Calendar {
  list(
    ws: Workspace,
    options?: CalendarPageOptions,
  ): Promise<CalendarPage<CalendarInfo>>;
  events(
    ws: Workspace,
    range: CalendarRange,
    options?: CalendarPageOptions,
  ): Promise<CalendarPage<CalendarEvent>>;
  onDidChange(
    ws: Workspace,
    range: CalendarRange,
    listener: (change: CalendarChange) => void,
    options?: CalendarOptions,
  ): Disposable;
  openSettings(
    ws: Workspace,
    options?: CalendarOptions,
  ): Promise<{ status: "opened" }>;
}
