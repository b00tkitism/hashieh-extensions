# The SDK showcase

`examples/showcase` is a plugin that lists the features of SDK 1.0.0 in
plain words. Each entry has a **Try it** button that really does it and shows
the result, or says why it cannot run here (no AI provider, no internet, no
second person, a phone or a desktop only). It changes only a note called
"Showcase playground" that it makes itself, and **Clean up everything** removes
what it made by moving those notes to Trash.

The separate [SDK 1.1.0 test consumer](../test/fixtures/capability-consumer.ts)
covers [roles, settings, grants, invitation links, public links and confirmed deletion](access.md). The showcase does
not request these permissions.

The default catalog omits this example. It is a plugin of the stable
tier, so it shows `@hashieh-ext/api` only. The internals tier has its own example,
[`examples/internals`](../examples/internals/renderer.ts): a block with a schema
and a view, and a command that counts notes and tags through AFFiNE's services.

## Offer it in a catalog

```sh
BA_SHOWCASE=1 node marketplace/build.mjs
```

Use a test profile. For a [deployment build](publishing.md#deployment-builds),
bundle the resulting `marketplace/catalog` in the test client. Everyone using
that build gets the showcase on supported platforms. For a
[development build](publishing.md#development-builds), serve that catalog and
install **SDK showcase** from **Settings → Plugins**. Open it from the sidebar
or run the **SDK showcase** command.

## Adding an SDK feature

`npm test` fails when the SDK has a feature that no demo covers, and names it.
Add one entry to the area file that fits (`examples/showcase/area-*.ts`):

```ts
{
  id: "notes.pin",
  title: "Pin a note",
  sentence: "A plugin can keep a note at the top of the list.",
  needs: ["workspace.write", "storage"],
  covers: ["Docs.pin"],
  async run({ ctx }) {
    // Call the new member here, only on the playground.
    return "What happened, in plain words.";
  },
}
```

- `covers` holds the names the test prints: the declaring type and the member.
  The test checks that the demo's code, or the code it calls, really uses each.
- `needs` lists the permissions that are asked for before `run`.
- Return a sentence, or call `say`. Call `cannot("why")` when it cannot run here.
- A new permission, slot, menu or contribution also belongs in the manifest.
- A new area is a new file and one line in `examples/showcase/areas.ts`.
- A feature that no demo can show goes into `exceptions.ts` with its reason. The
  panel lists it.

## Checks

```sh
node --test test/showcase.test.mjs            # coverage and the catalog option
node test/integration/showcase.mjs ../affine  # the test kit and Chromium
```

The second one needs the built web app of the AFFiNE checkout.
