import {
  ensurePlayground,
  openPlayground,
  paragraph,
  show,
  wait,
  workspace,
  type Area,
} from "./common";

export const people: Area = {
  id: "people",
  title: "People and presence",
  demos: [
    {
      id: "people.presence",
      title: "See who is here",
      sentence:
        "A plugin can show who else is on a block right now and share small facts such as a cursor.",
      needs: ["workspace.write", "storage"],
      covers: [
        "DocHandle.presence",
        "Presence.peers",
        "Presence.watch",
        "Presence.join",
        "PresenceWatch.signal",
        "PresenceWatch.forget",
        "PresenceSession.active",
        "PresenceSession.update",
      ],
      async run(t) {
        const doc = await openPlayground(t);
        const id = paragraph(doc);
        const watch = t.keep(doc.presence.watch(id, () => {}));
        const session = t.keep(
          doc.presence.join(id, () => {}, { role: "editor" }),
        );
        session.update({ doing: "trying the showcase" });
        await wait(200);
        const here = doc.presence.peers(id);
        watch.forget("nobody");
        const state = `joined: ${session.active}, watching: ${!watch.signal.aborted}`;
        session.dispose();
        watch.dispose();
        return here.length > 1
          ? `Here now: ${show(here.map((p) => p.name))} (${state}).`
          : `Only you are here (${state}). With a second person you would see them.`;
      },
    },
    {
      id: "people.user",
      title: "Know who you are and who else works here",
      sentence:
        "A plugin can see your name and, if you allow it, the members of a shared workspace.",
      needs: ["members.read"],
      covers: [
        "PluginContext.user",
        "CurrentUser.current",
        "CurrentUser.onDidChange",
        "Workspaces.members",
        "capability members.read",
      ],
      async run({ ctx, say, keep }) {
        keep(ctx.user.onDidChange(() => ctx.log.info("User changed")));
        say(`Signed in as: ${ctx.user.current()?.name ?? "nobody (local)"}.`);
        const members = await ctx.workspaces.members(workspace(ctx), {
          limit: 10,
        });
        return `Members: ${show(members.map((m) => m.name))}.`;
      },
    },
    {
      id: "people.comments",
      title: "Comment on a note",
      sentence:
        "A plugin can read comments and, if you allow it, add, answer, resolve and remove them.",
      needs: ["workspace.write", "storage", "comments.read", "comments.write"],
      covers: [
        "PluginContext.comments",
        "Comments.create",
        "Comments.reply",
        "Comments.update",
        "Comments.resolve",
        "Comments.list",
        "Comments.watch",
        "Comments.remove",
        "capability comments.read",
        "capability comments.write",
      ],
      async run({ ctx, keep }) {
        const id = await ensurePlayground(ctx);
        const ws = workspace(ctx);
        keep(ctx.comments.watch(ws, id, () => {}, () => {}));
        const made = await ctx.comments.create(ws, id, {
          text: "A comment from the showcase",
        });
        const answer = await ctx.comments.reply(ws, id, made.id, "A reply");
        await ctx.comments.update(ws, id, answer.id, "A better reply");
        await ctx.comments.resolve(ws, id, made.id, true);
        const count = (await ctx.comments.list(ws, id)).length;
        await ctx.comments.remove(ws, id, made.id);
        return `Added, answered, resolved and removed a comment (${count} on the note meanwhile).`;
      },
    },
  ],
};
