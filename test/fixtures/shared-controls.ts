import type {
  BadgeTone,
  ControlBadge,
  ControlChoice,
  ControlPicker,
  ControlPickerOptions,
  Panel,
  PluginContext,
  SharedControls,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function sharedControlsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const controls: SharedControls = ctx.ui.controls;
  let panel: Panel | undefined;
  let badge: ControlBadge | undefined;
  let progress: ReturnType<typeof ctx.ui.controls.progress> | undefined;
  let generic: ControlPicker | undefined;
  let member: ControlPicker | undefined;
  let note: ControlPicker | undefined;
  let date: string | undefined;
  const events: Array<{ kind: string; value: string | null }> = [];
  const label = (index: number) =>
    index === 2 ? "Green · سبز" : "Option " + index;
  const choices: ControlChoice[] = Array.from({ length: 8 }, (_, index) => ({
    id: "option-" + index,
    label: label(index),
    detail: "Item " + index,
    disabled: index === 3,
  }));
  const close = () => panel?.dispose();
  ctx.subscriptions.push({ dispose: close });
  return {
    sharedControlsSupported: () =>
      ctx.env.supports("shared-controls") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("members.read"),
    controlNote: () =>
      ctx.docs.create(workspace(), { title: "Control note · سند آزمایشی" }),
    openSharedControls() {
      close();
      events.length = 0;
      const ws = workspace();
      panel = ctx.ui.openPanel(
        "Fields · فیلدها",
        (root, owner) => {
          const options = (kind: string): ControlPickerOptions => ({
            signal: owner.signal,
            disabled: false,
            onChange(value) {
              events.push({ kind, value });
            },
          });
          const tone: BadgeTone = "accent";
          badge = controls.badge("Planned · برنامه", { tone });
          progress = ctx.ui.controls.progress("Progress · پیشرفت", {
            value: 1,
            max: 4,
          });
          date = "2026-03-04";
          const day = ctx.ui.controls.date("Date · تاریخ", {
            min: "2026-03-01",
            max: "2026-12-31",
            value: date,
            onChange(value) {
              date = value;
            },
          });
          generic = controls.picker("Color · رنگ", choices, options("generic"));
          note = controls.relationship(
            ws,
            "Related note · سند",
            options("note"),
          );
          member =
            ws.kind === "cloud"
              ? controls.person(ws, "Member · عضو", options("member"))
              : undefined;
          const stack = document.createElement("div");
          stack.style.cssText =
            "display:grid;grid-template-columns:minmax(0,1fr);gap:10px;overflow:auto;max-height:68dvh";
          stack.append(badge, progress, day, generic, note);
          if (member) stack.append(member);
          root.append(stack);
          const owned = [generic, note, member];
          return {
            dispose() {
              for (const item of owned) item?.dispose();
            },
          };
        },
        { presentation: "auto" },
      );
    },
    updateSharedControls(disabled: boolean) {
      generic!.disabled = disabled;
      badge!.set("Done · انجام شد", "success");
      progress!.set(4, 4);
    },
    setControlNote: (id: string | null) => note!.set(id),
    chooseControlMember: () => member?.choose(),
    sharedControlState: () => ({
      generic: generic?.value,
      member: member?.value,
      note: note?.value,
      date,
      disabled: generic?.disabled,
      closed:
        generic?.signal.aborted &&
        note?.signal.aborted &&
        (!member || member.signal.aborted),
      events: events.slice(),
    }),
    closeSharedControls: close,
  };
}
