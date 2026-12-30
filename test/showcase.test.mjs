import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

import ts from "typescript";

import { buildCatalog, packagePlugin } from "../packages/cli/build.mjs";

// The showcase has to follow the SDK. This lists every public feature from the
// SDK's own types, and compares it with what the demos of examples/showcase
// claim and with what their code really calls. Sensitive requests are shown
// by the isolated integration consumer so the showcase never has to request
// access to workspace roles or deletion of real notes.
const sdk = resolve(import.meta.dirname, "..");
const api = join(sdk, "packages/api");
const showcase = join(sdk, "examples/showcase");

/** The name of a member, from the declarations around it. */
function nameOf(declaration) {
  const parts = [];
  for (let node = declaration; node; node = node.parent) {
    if (ts.isPropertySignature(node) || ts.isPropertyDeclaration(node)) {
      parts.unshift(node.name.getText());
    } else if (ts.isMethodSignature(node) || ts.isMethodDeclaration(node)) {
      parts.unshift(node.name.getText() + (node === declaration ? "" : "()"));
    } else if (
      ts.isInterfaceDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isTypeAliasDeclaration(node)
    ) {
      parts.unshift(node.name.text);
      break;
    }
  }
  return parts.join(".");
}

function load(apiDir, files) {
  const program = ts.createProgram(
    [join(apiDir, "index.d.ts"), join(apiDir, "worker.d.ts"), ...files],
    {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: [],
      lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      paths: {
        "@hashieh-ext/api": [join(apiDir, "index.d.ts")],
        "@hashieh-ext/api/worker": [join(apiDir, "worker.d.ts")],
      },
    },
  );
  const checker = program.getTypeChecker();
  const inApi = (node) => node.getSourceFile().fileName.startsWith(apiDir + "/");
  const resolveAlias = (symbol) =>
    symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol;
  return { program, checker, inApi, resolveAlias };
}

/** Every public feature of the SDK. */
function features(apiDir) {
  const { program, checker, inApi, resolveAlias } = load(apiDir, []);
  const found = new Set();
  const seen = new Set();
  function visit(type, depth) {
    if (!type || seen.has(type) || depth > 40) {
      return;
    }
    seen.add(type);
    type.aliasTypeArguments?.forEach((item) => visit(item, depth + 1));
    if (type.isUnionOrIntersection()) {
      type.types.forEach((item) => visit(item, depth + 1));
      return;
    }
    if (!(type.flags & ts.TypeFlags.Object)) {
      return;
    }
    for (const item of checker.getTypeArguments(type)) {
      visit(item, depth + 1);
    }
    for (const signature of type.getCallSignatures()) {
      visit(signature.getReturnType(), depth + 1);
      for (const parameter of signature.getParameters()) {
        visit(checker.getTypeOfSymbol(parameter), depth + 1);
      }
    }
    const own = type.symbol?.declarations?.[0];
    if (own && !inApi(own)) {
      return;
    }
    const members = checker
      .getPropertiesOfType(type)
      .filter((member) => member.declarations?.some(inApi));
    // A context, handle or host object has something to call, on itself or one
    // step further, as ctx.storage does; so has an error class. Plain data does
    // not, and its fields are not features of their own.
    const callable = (of) =>
      checker.getNonNullableType(checker.getTypeOfSymbol(of));
    const calls = (of) => callable(of).getCallSignatures().length > 0;
    const object =
      type.symbol?.flags & ts.SymbolFlags.Class ||
      members.some(
        (member) =>
          calls(member) ||
          callable(member)
            .getProperties()
            .some((inner) => inner.declarations?.some(inApi) && calls(inner)),
      );
    for (const member of members) {
      if (object) {
        found.add(nameOf(member.declarations.find(inApi)));
      }
      visit(checker.getTypeOfSymbol(member), depth + 1);
    }
  }
  const exported = checker.getExportsOfModule(
    checker.getSymbolAtLocation(
      program.getSourceFile(join(apiDir, "index.d.ts")),
    ),
  );
  const declared = (name) => {
    const symbol = exported.find((item) => item.name === name);
    assert(symbol, `The SDK no longer exports ${name}`);
    return checker.getDeclaredTypeOfSymbol(resolveAlias(symbol));
  };
  for (const name of [
    "PluginContext",
    "ScopedPluginContext",
    "ConfigureHost",
    "PluginModule",
    "PluginError",
    "AIError",
  ]) {
    visit(declared(name), 0);
  }
  const values = (type) => (type.types ?? [type]).map((item) => item.value);
  for (const value of values(declared("Capability"))) {
    found.add(`capability ${value}`);
  }
  for (const value of values(declared("SlotName"))) {
    found.add(`slot ${value}`);
  }
  for (const value of values(declared("CommandMenu"))) {
    found.add(`menu ${value}`);
  }
  for (const value of values(declared("Surface"))) {
    found.add(`surface ${value}`);
  }
  const contributes = checker.getNonNullableType(
    checker.getTypeOfSymbol(declared("Manifest").getProperty("contributes")),
  );
  for (const member of contributes.getProperties()) {
    found.add(`contributes ${member.name}`);
  }
  for (const symbol of exported) {
    if (resolveAlias(symbol).flags & ts.SymbolFlags.Function) {
      found.add(`function ${symbol.name}`);
    }
  }
  found.add("function serveWorker");
  return found;
}

/** What each demo claims, and what its code really calls. */
async function demos(apiDir, dir) {
  const files = (await readdir(dir))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => join(dir, name));
  const manifest = JSON.parse(
    await readFile(join(dir, "affine-plugin.json"), "utf8"),
  );
  const consumer = join(sdk, "test/fixtures/capability-consumer.ts");
  const scopedConsumer = join(sdk, "test/fixtures/scoped-notes.ts");
  const routed = join(sdk, "test/fixtures/view-service.ts");
  const { program, checker, inApi, resolveAlias } = load(apiDir, [
    ...files,
    consumer,
    scopedConsumer,
    routed,
  ]);
  const fixtureDir = join(sdk, "test/fixtures") + "/";
  const local = (node) => {
    const file = node.getSourceFile().fileName;
    return file.startsWith(dir + "/") || file.startsWith(fixtureDir);
  };
  const result = [];

  function used(demo, configure) {
    const members = new Set();
    const strings = new Set();
    const seen = new Set();
    const add = (symbol) => {
      for (const declaration of symbol?.declarations ?? []) {
        if (inApi(declaration)) {
          members.add(
            ts.isFunctionDeclaration(declaration)
              ? `function ${declaration.name.text}`
              : nameOf(declaration),
          );
        }
      }
    };
    const member = (type, name) => {
      if (!type) {
        return;
      }
      const whole = checker.getNonNullableType(type);
      add(checker.getPropertyOfType(whole, name));
      for (const part of whole.isUnion() ? whole.types : []) {
        add(checker.getPropertyOfType(part, name));
      }
    };
    function follow(node) {
      let symbol = ts.isShorthandPropertyAssignment(node.parent)
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node);
      if (!symbol) {
        return;
      }
      symbol = resolveAlias(symbol);
      for (const declaration of symbol.declarations ?? []) {
        if (inApi(declaration) && ts.isFunctionDeclaration(declaration)) {
          add(symbol);
        } else if (
          local(declaration) &&
          !seen.has(declaration) &&
          (ts.isFunctionDeclaration(declaration) ||
            ts.isVariableDeclaration(declaration) ||
            ts.isClassDeclaration(declaration))
        ) {
          seen.add(declaration);
          walk(declaration);
        }
      }
    }
    function walk(node) {
      if (ts.isTypeNode(node)) {
        return;
      }
      if (ts.isPropertyAccessExpression(node)) {
        add(checker.getSymbolAtLocation(node.name));
      } else if (
        ts.isElementAccessExpression(node) &&
        ts.isStringLiteralLike(node.argumentExpression)
      ) {
        member(
          checker.getTypeAtLocation(node.expression),
          node.argumentExpression.text,
        );
      } else if (ts.isObjectLiteralExpression(node)) {
        const context = checker.getContextualType(node);
        for (const property of node.properties) {
          const name = property.name?.getText().replace(/^["']|["']$/g, "");
          if (name) {
            member(context, name);
          }
        }
      } else if (ts.isObjectBindingPattern(node)) {
        const type = checker.getTypeAtLocation(node);
        for (const element of node.elements) {
          member(type, (element.propertyName ?? element.name).getText());
        }
      } else if (ts.isStringLiteralLike(node)) {
        strings.add(node.text);
      } else if (ts.isIdentifier(node)) {
        follow(node);
      }
      ts.forEachChild(node, walk);
    }
    if (configure) walk(configure);
    for (const property of demo.properties) {
      // The claim itself is not a use.
      if (property.name?.getText() !== "covers") {
        walk(property);
      }
    }
    return { members, strings };
  }

  let serves = false;
  const calls = (node) => {
    serves ||=
      ts.isCallExpression(node) &&
      node.expression.getText() === "serveWorker";
    ts.forEachChild(node, calls);
  };
  const worker = program.getSourceFile(join(dir, "worker.ts"));
  if (worker) {
    calls(worker);
  }

  // What the manifest declares counts for a demo that names it.
  function declared(name, { members, strings }, definition = manifest) {
    const [kind, value] = name.split(" ");
    const contributes = definition.contributes ?? {};
    const commands = contributes.commands ?? [];
    const names = (ids) => ids.some((id) => strings.has(id));
    if (kind === "capability") {
      return (
        strings.has(value) &&
        [
          ...(definition.capabilities ?? []),
          ...(definition.optionalCapabilities ?? []),
        ].includes(value)
      );
    }
    // worker.ts answers, and the demo starts it.
    if (name === "function serveWorker") {
      return serves && strings.has("dist/worker.js");
    }
    if (kind === "slot") {
      return (
        (members.has("Slots.register") && strings.has(value)) ||
        names(
          (contributes.slots ?? [])
            .filter((item) => item.slot === value)
            .map((item) => item.id),
        )
      );
    }
    if (kind === "menu") {
      return names(
        commands
          .filter((item) => item.menus?.includes(value))
          .map((item) => item.id),
      );
    }
    if (kind === "surface") {
      // Commands added while running name their surfaces in the code.
      return (
        (members.has("Command.editor.surfaces") && strings.has(value)) ||
        names(
          commands
            .filter((item) => item.editor?.surfaces.includes(value))
            .map((item) => item.id),
        )
      );
    }
    if (kind === "contributes") {
      const items = contributes[value];
      if (value === "settings") {
        return Boolean(items) && members.has("Settings.get");
      }
      return names((items ?? []).map((item) => item.id ?? item));
    }
    return false;
  }

  const renderer = program.getSourceFile(join(dir, "renderer.ts"));
  const moduleExports = new Set(
    checker
      .getExportsOfModule(checker.getSymbolAtLocation(renderer))
      .map((symbol) => symbol.name),
  );

  for (const file of files) {
    const source = program.getSourceFile(file);
    const visit = (node) => {
      if (ts.isObjectLiteralExpression(node)) {
        const field = (name) =>
          node.properties.find((item) => item.name?.getText() === name);
        const covers = field("covers")?.initializer;
        if (covers && field("id") && field("run")) {
          assert(
            ts.isArrayLiteralExpression(covers) &&
              covers.elements.every(ts.isStringLiteralLike),
            `${file}: write "covers" as a list of quoted names`,
          );
          const uses = used(node);
          result.push({
            id: field("id").initializer.text,
            file,
            covers: covers.elements.map((item) => item.text),
            uses: (name) =>
              uses.members.has(name) ||
              declared(name, uses) ||
              (name.startsWith("PluginModule.") &&
                moduleExports.has(name.slice("PluginModule.".length))),
          });
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  // Use the very same typed-member check for the test-only example, plus
  // its actual manifest. Claims are deliberately outside the code it checks.
  const source = program.getSourceFile(consumer);
  const errors = program.getSourceFiles()
    .filter((file) => file.fileName.startsWith(fixtureDir))
    .flatMap((file) => ts.getPreEmitDiagnostics(program, file));
  assert.equal(
    errors.length,
    0,
    ts.formatDiagnostics(errors, {
      getCurrentDirectory: () => sdk,
      getCanonicalFileName: (file) => file,
      getNewLine: () => "\n",
    }),
  );
  const permissions = JSON.parse(
    await readFile(join(sdk, "test/fixtures/access-manifest.json"), "utf8"),
  );
  const activation = source.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name.text === "activate",
  );
  const fixture = activation.body.statements
    .flatMap((node) =>
      ts.isVariableStatement(node)
        ? [...node.declarationList.declarations]
        : [],
    )
    .find((node) => node.name.getText() === "fixture");
  const configuration = source.statements.find((node) =>
    ts.isFunctionDeclaration(node) && node.name.text === "configure"
  );
  const callsInConsumer = used(fixture.initializer, configuration?.body);
  const scopedPermissions = JSON.parse(
    await readFile(join(sdk, "test/fixtures/scoped-notes-manifest.json"), "utf8"),
  );
  const crossPermissions = JSON.parse(
    await readFile(join(sdk, "test/fixtures/cross-workspace-notes-manifest.json"), "utf8"),
  );
  const scopedActivation = program.getSourceFile(scopedConsumer).statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name.text === "activate",
  );
  const scopedCalls = used({ properties: [] }, scopedActivation.body);
  result.push({
    id: "test-scoped-notes",
    file: scopedConsumer,
    covers: [
      "capability notes.scoped",
      "capability workspaces.cross",
      "ScopedPluginContext.plugin",
      "ScopedPluginContext.signal",
      "ScopedPluginContext.env",
      "ScopedPluginContext.env.supports",
      "ScopedPluginContext.env.platform",
      "ScopedPluginContext.commands",
      "ScopedPluginContext.commands.register",
      "ScopedPluginContext.permissions",
      "ScopedPluginContext.permissions.has",
      "ScopedPluginContext.scopedNotes",
      "ScopedNotes.request",
      "ScopedNotes.requestFromWorkspace",
      "CrossWorkspaceNotes.workspaceId",
      "CrossWorkspaceNotes.destinationWorkspaceId",
      "CrossWorkspaceNotes.canRequestCopy",
      "CrossWorkspaceNotes.signal",
      "CrossWorkspaceNotes.expiresAt",
      "CrossWorkspaceNotes.dispose",
      "CrossWorkspaceNotes.list",
      "CrossWorkspaceNotes.read",
      "CrossWorkspaceNotes.requestCopy",
      "ApprovedNotes.workspaceId",
      "ApprovedNotes.scope",
      "ApprovedNotes.actions",
      "ApprovedNotes.expiresAt",
      "ApprovedNotes.signal",
      "ApprovedNotes.dispose",
      "ApprovedNotes.list",
      "ApprovedNotes.read",
      "ApprovedNotes.append",
      "ApprovedNotes.requestExport",
      "ApprovedNotes.requestPublication",
      "ApprovedNotes.requestRole",
    ],
    uses: (name) =>
      scopedCalls.members.has(name) ||
      declared(name, scopedCalls, scopedPermissions) ||
      declared(name, scopedCalls, crossPermissions),
  });
  const routedFixture = program.getSourceFile(routed).statements
    .filter(ts.isVariableStatement)
    .flatMap((node) => [...node.declarationList.declarations])
    .find((node) => node.name.getText() === "routedConsumer");
  const routedCalls = used(routedFixture.initializer);
  result.push({
    id: "test-view-service",
    file: routed,
    covers: [
      "PluginServices.describe",
      "ViewHandle.setRoute",
      "ViewHandle.unsavedWork",
      "ViewProps.route",
      "ViewProps.route.path",
      "ViewProps.route.signal",
      "ViewProps.route.unavailable",
      "Views.link",
    ],
    uses: (name) => routedCalls.members.has(name),
  });
  result.push({
    id: "test-access",
    file: consumer,
    covers: [
      "Settings.edit",
      "PreferenceEdit.reset",
      "PreferenceEdit.set",
      "PreferenceEdit.source",
      "PreferenceEdit.value",
      "RecordImportOptions.restore",
      "RecordImportPreview.checkpoint",
      "StructuredRecords.loadFields",
      "PluginContext.access",
      "AccessControl.workspace",
      "AccessControl.policy",
      "AccessControl.openPolicySettings",
      "AccessControl.onDidChangePolicy",
      "AccessControl.members",
      "AccessControl.onDidChangeRoles",
      "PluginContext.publicLinks",
      "PublicLinks.get",
      "PublicLinks.list",
      "PublicLinks.requestPublish",
      "PublicLinks.requestChangeMode",
      "PublicLinks.requestCopy",
      "PublicLinks.requestRevoke",
      "capability links.read",
      "capability links.publish",
      "capability links.copy",
      "PluginContext.documentAccess",
      "DocumentAccess.list",
      "DocumentAccess.onDidChange",
      "DocumentAccess.requestGrant",
      "DocumentAccess.requestChangeRole",
      "DocumentAccess.requestRevoke",
      "capability grants.read",
      "capability grants.manage",
      "PluginContext.invitationLinks",
      "InvitationLinks.get",
      "InvitationLinks.requestGenerate",
      "InvitationLinks.requestRenew",
      "InvitationLinks.requestCopy",
      "InvitationLinks.requestRevoke",
      "capability invites.read",
      "capability invites.manage",
      "capability invites.copy",
      "PluginContext.membership",
      "Membership.listPending",
      "Membership.requestInvite",
      "Membership.requestApprove",
      "Membership.requestDismiss",
      "Membership.requestRemove",
      "Membership.requestChangeRole",
      "capability membership.read",
      "capability membership.invite",
      "capability membership.manage",
      "PluginContext.history",
      "PageHistory.list",
      "PageHistory.open",
      "PageHistory.compare",
      "PageHistory.requestRestore",
      "PluginContext.people",
      "People.pick",
      "PluginContext.inbox",
      "Inbox.page",
      "Inbox.unread",
      "Inbox.watchUnread",
      "Inbox.markRead",
      "Inbox.open",
      "PluginContext.mentions",
      "Mentions.requestComment",
      "Mentions.requestInsert",
      "Mentions.requestUpdate",
      "People.resolve",
      "People.search",
      "Comments.page",
      "Comments.get",
      "Comments.open",
      "Comments.edit",
      "capability history.read",
      "capability history.restore",
      "capability canvas.export",
      "capability pdf.read",
      "capability clipboard.copy",
      "capability notes.export",
      "capability notes.import",
      "capability workbench.read",
      "capability workbench.navigate",
      "capability workbench.manage",
      "capability settings.open",
      "capability workspaces.open",
      "capability workspaces.create",
      "capability sync.read",
      "capability sync.retry",
      "capability workspaces.profile",
      "capability storage.limits",
      "capability workspaces.export",
      "capability workspaces.import",
      "capability calendar.read",
      "capability shortcuts.system",
      "capability integrations.read",
      "capability integrations.sync",
      "capability native.actions",
      "capability files.shared",
      "capability files.directory",
      "capability ai.conversations",
      "capability ai.interface",
      "capability records.read",
      "capability records.offline",
      "capability records.write",
      "capability records.manage",
      "capability records.authorize",
      "capability records.export",
      "capability records.files.read",
      "capability records.files.write",
      "capability storage.export",
      "capability storage.import",
      "capability records.history",
      "capability records.share",
      "capability records.delete",
      "capability records.drafts",
      "capability records.sync",
      "capability records.approve",
      "capability records.jobs",
      "capability records.connections",
      "capability records.notify",
      "capability records.submissions",
      "capability editor.fields",
      "capability editor.observe",
      "capability editor.suggest",
      "capability embeds.external",
      "capability search.provide",
      "capability appearance.read",
      "capability appearance.manage",
      "capability templates.read",
      "capability templates.manage",
      "capability favorites.write",
      "capability notes.read",
      "capability inbox.write",
      "capability inbox.read",
      "capability mentions.notify",
      "Editor.registerSuggestionGroup",
      "Editor.registerEditingContext",
      "EditingContextOptions.completion",
      "EditingContextOptions.completion.provide",
      "EditingContextOptions.completion.trigger",
      "EditingContextOptions.id",
      "EditingContextOptions.rule",
      "EditingContextOptions.rule.match",
      "EditingContextOptions.rule.replace",
      "EditingContextOptions.targets",
      "EditingContextOptions.validate",
      "EditorUI.registerBlockExtras",
      "Editor.instances",
      "Editor.watchInstances",
      "EditorSuggestionGroup.id",
      "EditorSuggestionGroup.label",
      "EditorSuggestionGroup.picker",
      "EditorSuggestionGroup.provide",
      "PluginContext.tables",
      "RichTables.cell",
      "RichTables.page",
      "RichTables.update",
      "PluginContext.inline",
      "InlineObjects.get",
      "InlineObjects.format",
      "InlineObjects.requestInsert",
      "InlineObjects.requestUpdate",
      "NativeTransferOptions.signal",
      "NativeTransferOptions.onProgress",
      "PluginContext.transfer",
      "NativeTransfer.exportPage",
      "NativeTransfer.importArchive",
      "ClipboardTransfer.requestCopyBlocks",
      "ClipboardTransfer.requestCopySelection",
      "AttachmentAction.id",
      "AttachmentAction.kinds",
      "AttachmentAction.run",
      "AttachmentAction.title",
      "Attachments.get",
      "Attachments.open",
      "Attachments.registerAction",
      "Attachments.reveal",
      "CanvasAction.format",
      "CanvasAction.placement",
      "CanvasAction.run",
      "CanvasAction.write",
      "DatabaseActions.registerDatabaseAction",
      "ContextMenuAction.id",
      "ContextMenuAction.menu",
      "ContextMenuAction.run",
      "ContextMenuAction.title",
      "ContextMenus.registerMenuAction",
      "PluginContext.env.compatibility",
      "ConfigureHost.registerRecordType",
      "PluginContext.records",
      "StructuredRecords.allocateId",
      "StructuredRecords.create",
      "StructuredRecords.get",
      "StructuredRecords.prepare",
      "StructuredRecords.query",
      "StructuredRecords.asOf",
      "StructuredRecords.policyRevision",
      "StructuredRecords.quotas",
      "StructuredRecords.cache",
      "StructuredRecords.cacheSupport",
      "StructuredRecords.restoreCache",
      "StructuredRecords.forgetCache",
      "RecordScopeAdministration.choiceValues",
      "RecordScopeAdministration.scopeMembers",
      "RecordScopeAdministration.updateScope",
      "RecordCache.persistent",
      "RecordCache.read",
      "RecordCache.count",
      "RecordCache.expiresAt",
      "RecordCache.dispose",
      "RecordDelivery.change",
      "RecordDelivery.history",
      "RecordDelivery.list",
      "RecordDelivery.push",
      "StructuredRecords.delivery",
      "RecordJobs.batch",
      "RecordJobs.cancel",
      "RecordJobs.cancelRun",
      "RecordJobs.cancelChain",
      "RecordJobs.list",
      "RecordJobs.occurrences",
      "RecordJobs.pause",
      "RecordJobs.replay",
      "RecordJobs.resume",
      "RecordJobs.retry",
      "RecordJobs.runs",
      "RecordJobs.schedule",
      "StructuredRecords.jobs",
      "RecordConnections.available",
      "RecordConnections.change",
      "RecordConnections.list",
      "RecordConnections.progress",
      "RecordConnections.receipts",
      "RecordConnections.reconcile",
      "RecordSubmissions.audit",
      "RecordSubmissions.enable",
      "RecordSubmissions.renew",
      "RecordSubmissions.rotate",
      "RecordSubmissions.suspend",
      "RecordSubmissions.list",
      "RecordSubmissions.revoke",
      "StructuredRecords.connections",
      "StructuredRecords.submissions",
      "RecordRelationships.removeMissing",
      "RecordApprovals.cancel",
      "RecordApprovals.decide",
      "RecordApprovals.get",
      "RecordApprovals.pending",
      "RecordApprovals.revise",
      "RecordApprovals.submit",
      "RecordApprovals.updates",
      "RecordApprovals.withdraw",
      "RecordImportPreview.restoreRelationships",
      "StructuredRecords.approvals",
      "RecordDrafts.discard",
      "RecordDrafts.list",
      "RecordDrafts.queue",
      "RecordDrafts.recover",
      "RecordDrafts.submit",
      "StructuredRecords.drafts",
      "RecordRelationships.link",
      "RecordRelationships.list",
      "RecordRelationships.unlink",
      "RecordSync.advance",
      "RecordSync.checkpoint",
      "RecordSync.mapping",
      "StructuredRecords.relationships",
      "StructuredRecords.sync",
      "StructuredRecords.remove",
      "RecordHierarchy.ancestors",
      "RecordHierarchy.children",
      "RecordHierarchy.move",
      "StructuredRecords.hierarchy",
      "RecordMigrationApply.onProgress",
      "RecordMigrationApply.signal",
      "RecordMigrationPreview.apply",
      "RecordMigrationPreview.direction",
      "RecordMigrationPreview.fromVersion",
      "RecordMigrationPreview.optional",
      "RecordMigrationPreview.renames",
      "RecordMigrationPreview.toVersion",
      "RecordMigrationPreview.type",
      "RecordMigrationProgress.completed",
      "RecordMigrationProgress.total",
      "RecordMigrations.previewMigration",
      "RecordViews.get",
      "RecordViews.list",
      "RecordViews.open",
      "RecordViews.remove",
      "RecordViews.save",
      "StructuredRecords.views",
      "RecordHistory.history",
      "RecordHistory.subscribe",
      "RecordHistory.watchQuery",
      "RecordSubscription.closed",
      "RecordSubscription.cursor",
      "RecordSubscription.dispose",
      "RecordSubscription.mute",
      "RecordSubscription.muted",
      "StorageImport.bytes",
      "StorageImport.extensionVersion",
      "StorageImport.formatVersion",
      "StorageImport.sections",
      "StorageArchives.exportArchive",
      "StorageArchives.previewImport",
      "StorageImport.restore",
      "RecordTransactions.commit",
      "RecordTransactions.allocateRetryKey",
      "RecordTransactions.receipt",
      "RecordAttachmentOptions.onProgress",
      "RecordAttachmentOptions.signal",
      "RecordArchiveOptions.onProgress",
      "RecordArchiveOptions.signal",
      "RecordArchives.exportArchive",
      "RecordArchives.previewImport",
      "RecordArchives.readAttachment",
      "RecordArchives.stageAttachment",
      "RecordImportOptions.duplicates",
      "RecordImportOptions.fields",
      "RecordImportPage.apply",
      "RecordImportPage.items",
      "RecordImportPage.stage",
      "RecordImportPreview.referenceUpdates",
      "RecordImportPage.next",
      "RecordImportPage.skipped",
      "RecordImportPreview.extensionVersion",
      "RecordImportPreview.formatVersion",
      "RecordImportPreview.page",
      "RecordImportPreview.summary",
      "StructuredRecords.authorize",
      "StructuredRecords.policy",
      "StructuredRecords.update",
      "StructuredRecords.validate",
      "RecordBulk.previewBulk",
      "RecordBulkOptions.onProgress",
      "RecordBulkOptions.signal",
      "RecordBulkOutcome.items",
      "RecordBulkOutcome.status",
      "RecordBulkOutcome.undo",
      "RecordBulkPreview.apply",
      "RecordBulkPreview.items",
      "RuntimeDiagnostics.runtime",
      "AIControls.controls",
      "ControlPicker.disabled",
      "ControlPicker.signal",
      "ControlPicker.value",
      "ControlPickerOptions.disabled",
      "ControlPickerOptions.onChange",
      "ControlPickerOptions.signal",
      "ControlBadge.set",
      "ControlPicker.choose",
      "ControlPicker.set",
      "SharedControls.badge",
      "SharedControls.person",
      "SharedControls.picker",
      "SharedControls.relationship",
      "PersistentAnchors.create",
      "PersistentAnchors.remove",
      "PersistentAnchors.resolve",
      "PluginContext.anchors",
      "Properties.defineTyped",
      "Properties.readTyped",
      "Properties.renameTyped",
      "Properties.writeTyped",
      "AIArtifactProvider.id",
      "AIArtifactProvider.preview",
      "AIArtifactProvider.title",
      "AIContextSource.id",
      "AIContextSource.provide",
      "AIContextSource.title",
      "AIReusableAction.id",
      "AIReusableAction.prepare",
      "AIReusableAction.title",
      "SharedAIConversation.kind",
      "SharedAIConversation.messages",
      "SharedAIConversation.signal",
      "AIConversations.choose",
      "AIInterface.registerAction",
      "AIInterface.registerArtifact",
      "AIInterface.registerContextSource",
      "PluginContext.conversations",
      "SharedAIConversation.onDidChange",
      "SharedAIConversation.reopen",
      "NativeActionHandle.dispose",
      "NativeActionHandle.signal",
      "NativeActionHandle.url",
      "DirectoryAccess.current",
      "DirectoryAccess.forget",
      "DirectoryAccess.list",
      "DirectoryAccess.onDidChange",
      "DirectoryAccess.read",
      "DirectoryAccess.request",
      "PluginContext.directories",
      "NativeActions.availability",
      "NativeActions.requestAction",
      "NativeActions.requestBadge",
      "NativeActions.requestSharedFile",
      "PluginContext.nativeActions",
      "Integrations.openSettings",
      "Integrations.requestSync",
      "Integrations.status",
      "PluginContext.integrations",
      "DesktopBackupOptions.onProgress",
      "DesktopBackupOptions.signal",
      "PluginContext.systemShortcuts",
      "SystemShortcuts.current",
      "SystemShortcuts.release",
      "SystemShortcuts.request",
      "Calendar.events",
      "Calendar.list",
      "Calendar.onDidChange",
      "Calendar.openSettings",
      "PluginContext.calendar",
      "DesktopBackups.openBackups",
      "DesktopBackups.requestExport",
      "DesktopBackups.requestImport",
      "DesktopBackups.requestRecovery",
      "PluginContext.backups",
      "PluginContext.sync",
      "SyncDiagnostics.requestRetry",
      "SyncDiagnostics.status",
      "SyncDiagnostics.watch",
      "WorkspaceProfiles.profile",
      "WorkspaceProfiles.requestProfileSettings",
      "WorkspaceLimits.storageLimits",
      "WorkspaceLifecycle.choose",
      "WorkspaceLifecycle.requestCreate",
      "WorkspaceLifecycle.requestOpen",
      "AccessibilityUI.announce",
      "AccessibilityUI.keyboardGroup",
      "AccessibilityUI.rememberFocus",
      "FocusBookmark.restore",
      "KeyboardGroup.element",
      "KeyboardGroup.refresh",
      "MobileAction.id",
      "MobileAction.run",
      "MobileAction.surface",
      "MobileAction.title",
      "MobileAction.write",
      "MobileActions.registerAction",
      "NativePreviews.open",
      "NativePreviews.registerRecord",
      "PluginContext.mobile",
      "PluginContext.previews",
      "PreviewHandle.close",
      "PreviewHandle.closed",
      "PreviewHandle.id",
      "PluginContext.allDocs",
      "AllDocs.register",
      "AllDocsProvider.actions",
      "AllDocsProvider.badges",
      "AllDocsProvider.columns",
      "AllDocsProvider.filters",
      "AllDocsProvider.id",
      "AllDocsProvider.run",
      "AllDocsProvider.title",
      "AllDocsRegistration.update",
      "Settings.open",
      "Settings.registerSection",
      "Commands.native",
      "NativeCommands.availability",
      "NativeCommands.list",
      "NativeCommands.run",
      "PluginContext.documentHeader",
      "DocumentHeader.register",
      "DocumentHeaderProvider.id",
      "DocumentHeaderProvider.provide",
      "DocumentHeaderProvider.run",
      "DocumentHeaderRegistration.refresh",
      "SidebarTrees.registerSidebarTree",
      "SidebarTreeHandle.update",
      "WorkbenchLayouts.layout",
      "WorkbenchLayouts.changeLayout",
      "PluginContext.workbench",
      "WorkbenchNavigation.open",
      "WorkbenchNavigation.sidebars",
      "WorkbenchNavigation.setSidebar",
      "PluginContext.databaseDiscovery",
      "DatabaseDiscovery.find",
      "DatabaseDiscovery.schema",
      "DatabaseDiscovery.queryRows",
      "PluginContext.databaseInteraction",
      "DatabaseInteraction.state",
      "DatabaseInteraction.openRow",
      "DatabaseInteraction.revealCell",
      "DatabaseInteraction.setGroupCollapsed",
      "DatabaseCells.cellInfo",
      "DatabaseCells.editCell",
      "DatabaseCells.systemFields",
      "DatabaseChanges.onDidChangeDetails",
      "SavedDatabaseViews.viewSettings",
      "SavedDatabaseViews.updateView",
      "SavedDatabaseViews.copyView",
      "CanvasActions.registerAction",
      "CanvasActions.toolState",
      "CanvasActions.watchTools",
      "PDFInteraction.annotate",
      "PDFInteraction.annotations",
      "PDFInteraction.removeAnnotation",
      "PDFInteraction.reveal",
      "PDFInteraction.views",
      "PluginContext.attachments",
      "PluginContext.pdf",
      "PluginContext.blockActions",
      "BlockActions.get",
      "BlockActions.request",
      "PluginContext.nativeEmbeds",
      "NativeEmbeds.get",
      "NativeEmbeds.getCanvas",
      "NativeEmbeds.requestCanvasInsert",
      "NativeEmbeds.requestCanvasUpdate",
      "NativeEmbeds.requestInsert",
      "NativeEmbeds.requestUpdate",
      "PluginContext.find",
      "Search.registerResultProvider",
      "ResultProvider.id",
      "ResultProvider.label",
      "ResultProvider.filters",
      "ResultProvider.provide",
      "ResultProvider.run",
      "ResultRegistration.invalidate",
      "PageFind.start",
      "PageFind.next",
      "PageFind.previous",
      "PageFind.highlight",
      "PageFind.requestReplace",
      "PageFind.showNative",
      "PluginContext.backlinks",
      "NoteBacklinks.page",
      "NoteBacklinks.show",
      "NoteBacklinks.open",
      "PluginContext.outline",
      "DocumentOutline.page",
      "DocumentOutline.current",
      "DocumentOutline.watchCurrent",
      "DocumentOutline.reveal",
      "PluginContext.appearance",
      "AppearanceSettings.icons",
      "AppearanceSettings.get",
      "AppearanceSettings.update",
      "AppearanceSettings.preferences",
      "AppearanceSettings.requestPreference",
      "PluginContext.templates",
      "Templates.apply",
      "Templates.defaults",
      "Templates.requestDefaults",
      "Collections.rules",
      "Collections.preview",
      "Collections.updateRules",
      "Properties.layout",
      "Properties.arrange",
      "PluginContext.favorites",
      "Favorites.page",
      "Favorites.add",
      "Favorites.move",
      "Favorites.remove",
      "Folders.addLink",
      "Folders.removeLink",
      "DocMetadata.catalog",
      "DocLifecycle.requestPermanentDeletion",
      "capability access.read",
      "capability docs.delete",
    ],
    uses: (name) =>
      callsInConsumer.members.has(name) ||
      declared(name, callsInConsumer, permissions),
  });
  return result;
}

async function exceptions(dir) {
  const source = await readFile(join(dir, "exceptions.ts"), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext },
  }).outputText;
  const url = "data:text/javascript," + encodeURIComponent(code);
  return (await import(url)).exceptions;
}

async function check(apiDir, dir = showcase) {
  const all = features(apiDir);
  const list = await demos(apiDir, dir);
  const excused = await exceptions(dir);
  const covered = new Set(list.flatMap((demo) => demo.covers));
  return {
    all,
    demos: list,
    excused,
    missing: [...all]
      .filter((name) => !covered.has(name) && !excused[name])
      .sort(),
    unknown: [...covered, ...Object.keys(excused)].filter(
      (name) => !all.has(name),
    ),
    unused: list.flatMap((demo) =>
      demo.covers
        .filter((name) => all.has(name) && !demo.uses(name))
        .map((name) => `${demo.id}: ${name}`),
    ),
  };
}

let current;
const report = () => (current ??= check(api));

test("every public SDK feature has a demo in the showcase or the isolated access test", async (t) => {
  const { all, demos, excused, missing, unknown } = await report();
  t.diagnostic(
    `${all.size} features, ${all.size - missing.length - Object.keys(excused).length} shown by ${demos.length} demos, ${Object.keys(excused).length} exceptions`,
  );
  assert.deepEqual(
    missing,
    [],
    `No demo covers ${missing.length} SDK feature(s). Add a demo to the area file in examples/showcase that fits (see docs/showcase.md):\n  ${missing.join("\n  ")}`,
  );
  assert.deepEqual(unknown, [], "Claimed, but the SDK does not have it");
  for (const reason of Object.values(excused)) {
    assert(reason.length > 20, "An exception needs a reason in plain words");
  }
});

test("a demo really uses what it claims to cover", async () => {
  const { demos, unused } = await report();
  assert.deepEqual(unused, [], "Claimed, but not called by the demo's code");
  const ids = demos.map((demo) => demo.id);
  assert.equal(new Set(ids).size, ids.length, "Two demos share an id");
});

test("a new SDK member without a demo fails the check by name", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "showcase-api-"));
  t.after(() => rm(root, { recursive: true }));
  await cp(api, root, { recursive: true });
  const file = join(root, "types/storage.d.ts");
  const source = await readFile(file, "utf8");
  const changed = source.replace(
    "export interface Settings {",
    "export interface Settings {\n  madeUpMember(): void;",
  );
  assert.notEqual(changed, source);
  await writeFile(file, changed);
  const { missing } = await check(root);
  assert(missing.includes("Settings.madeUpMember"), missing.join(", "));
});

test("the catalog offers the showcase only when asked", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "showcase-market-"));
  t.after(() => rm(root, { recursive: true }));
  // The build reads and writes below its folder. Give it one of its own.
  for (const name of ["addons", "marketplace", "without"]) {
    await mkdir(join(root, name));
  }
  for (const name of ["examples", "node_modules"]) {
    await symlink(join(sdk, name), join(root, name));
  }
  // One plugin that the catalog has anyway.
  await buildCatalog(join(root, "catalog"), async (out) => [
    await packagePlugin(join(sdk, "examples/live-counter"), out),
  ]);
  const files = async (dir, prefix = "") => {
    const out = new Map();
    for (const item of await readdir(join(dir, prefix), {
      withFileTypes: true,
    })) {
      const name = join(prefix, item.name);
      if (item.isDirectory()) {
        for (const entry of await files(dir, name)) {
          out.set(...entry);
        }
      } else {
        out.set(name, await readFile(join(dir, name), "base64"));
      }
    }
    return out;
  };
  const build = async (env) => {
    const out = join(root, "marketplace/catalog");
    await rm(out, { recursive: true, force: true });
    await promisify(execFile)(
      process.execPath,
      [join(sdk, "marketplace/build.mjs")],
      { cwd: root, env: { ...process.env, BA_SHOWCASE: "", ...env } },
    );
    return files(out);
  };
  const plain = await build({});
  const again = await build({ BA_SHOWCASE: "0" });
  assert.deepEqual(again, plain);
  const offered = await build({ BA_SHOWCASE: "1" });
  const ids = (map) =>
    JSON.parse(Buffer.from(map.get("index.json"), "base64")).map((e) => e.id);
  assert(!ids(plain).includes("org.affine.showcase"));
  assert.deepEqual(ids(offered), [...ids(plain), "org.affine.showcase"]);
  for (const [name, bytes] of plain) {
    if (name !== "index.json") {
      assert.equal(offered.get(name), bytes, name);
    }
  }
});

// The file is saved, and the plugin says that it failed, if a time limit ends
// while the user still looks for a folder.
test("no plugin or demo puts a time limit on a dialog", async () => {
  const dialogs = /\.files\.(save|share|pick|pickDirectory|openForWrite)$/;
  // Nobody answers this one. Its comment says so.
  const known = ["examples/showcase/area-network.ts"];
  const limited = [];
  for (const folder of ["examples", "plugins", "addons", "shared"]) {
    for (const name of await readdir(join(sdk, folder), { recursive: true })) {
      const path = `${folder}/${name}`;
      if (!/\.tsx?$/.test(name) || /(^|\/)(dist|node_modules)\//.test(name)) {
        continue;
      }
      const text = await readFile(join(sdk, path), "utf8");
      const source = ts.createSourceFile(path, text, ts.ScriptTarget.ESNext, true);
      const waiting = new Set();
      (function names(node) {
        if (
          ts.isVariableDeclaration(node) &&
          node.initializer?.getText().includes("AbortSignal.timeout")
        ) {
          waiting.add(node.name.getText());
        }
        node.forEachChild(names);
      })(source);
      (function calls(node) {
        if (ts.isCallExpression(node)) {
          const callee = node.expression.getText();
          const given = node.arguments.map((item) => item.getText()).join();
          const isLimited =
            given.includes("AbortSignal.timeout") ||
            [...waiting].some((name) => new RegExp(`\\b${name}\\b`).test(given));
          if (
            isLimited &&
            (dialogs.test(callee) || callee.endsWith(".auth.authorize"))
          ) {
            limited.push(path);
          }
        }
        node.forEachChild(calls);
      })(source);
    }
  }
  assert.deepEqual(limited, known);
});
