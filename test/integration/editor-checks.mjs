// Run independent real-editor checks in the same disposable workspace.
// Flags can be combined so that startup and authentication happen just once.
const suites = [
  ["rich", "./rich-text.mjs", "testRichText"],
  ["tables", "./rich-tables.mjs", "testRichTables"],
  ["suggestions", "./editor-suggestions.mjs", "testEditorSuggestions"],
  ["inline", "./inline-objects.mjs", "testInline"],
  ["fields", "./editing-contexts.mjs", "testEditingContexts"],
  ["extras", "./native-block-extras.mjs", "testBlockExtras"],
  ["instances", "./editor-instances.mjs", "testEditorInstances"],
  ["isolated", "./isolated.mjs", "testIsolated"],
  ["workspace-extension-policy", "./workspace-extension-policy.mjs", "testWorkspaceExtensionPolicy"],
  ["scoped-notes", "./scoped-notes.mjs", "testScopedNotes"],
  ["cross-workspace-notes", "./cross-workspace-notes.mjs", "testCrossWorkspaceNotes"],
  ["access-audit", "./access-audit.mjs", "testAccessAudit"],
  ["compatibility", "./compatibility.mjs", "testCompatibility"],
  ["structured-records", "./structured-records.mjs", "testStructuredRecords"],
  ["record-migrations", "./record-migrations.mjs", "testRecordMigrations"],
  ["record-bulk", "./record-bulk.mjs", "testRecordBulk"],
  ["record-query", "./record-query.mjs", "testRecordQuery"],
  ["record-expressions", "./record-expressions.mjs", "testRecordExpressions"],
  ["record-offline", "./record-offline.mjs", "testRecordOffline"],
  ["record-rules", "./record-rules.mjs", "testRecordRules"],
  ["record-commit", "./record-commit.mjs", "testRecordCommit"],
  ["record-remove", "./record-remove.mjs", "testRecordRemove"],
  ["record-sync", "./record-sync.mjs", "testRecordSync"],
  ["record-drafts", "./record-drafts.mjs", "testRecordDrafts"],
  ["record-relationships", "./record-relationships.mjs", "testRecordRelationships"],
  ["record-approvals", "./record-approvals.mjs", "testRecordApprovals"],
  ["record-submissions", "./record-submissions.mjs", "testRecordSubmissions"],
  ["persistent-submissions", "./persistent-submissions.mjs", "testPersistentSubmissions"],
  ["record-connections", "./record-connections.mjs", "testRecordConnections"],
  ["record-jobs", "./record-jobs.mjs", "testRecordJobs"],
  ["record-delivery", "./record-delivery.mjs", "testRecordDelivery"],
  ["record-history", "./record-history.mjs", "testRecordHistory"],
  ["record-hierarchy", "./record-hierarchy.mjs", "testRecordHierarchy"],
  ["record-views", "./record-views.mjs", "testRecordViews"],
  ["record-archives", "./record-archives.mjs", "testRecordArchives"],
  ["storage-archives", "./storage-archives.mjs", "testStorageArchives"],
  ["runtime-diagnostics", "./runtime-diagnostics.mjs", "testRuntimeDiagnostics"],
  ["ai-controls", "./ai-controls.mjs", "testAIControls"],
  ["typed-properties", "./typed-properties.mjs", "testTypedProperties"],
  ["shared-controls", "./shared-controls.mjs", "testSharedControls"],
  ["anchors", "./anchors.mjs", "testAnchors"],
  ["ai-interface", "./ai-interface.mjs", "testAIInterface"],
  ["ai-conversations", "./ai-conversations.mjs", "testAIConversations"],
  ["directories", "./directories.mjs", "testDirectories"],
  ["native-actions", "./native-actions.mjs", "testNativeActions"],
  ["integrations", "./integrations.mjs", "testIntegrations"],
  ["system-shortcuts", "./system-shortcuts.mjs", "testSystemShortcuts"],
  ["calendar", "./calendar.mjs", "testCalendar"],
  ["desktop-backups", "./desktop-backups.mjs", "testDesktopBackups"],
  ["workspace-profile", "./workspace-profile.mjs", "testWorkspaceProfile"],
  ["sync-diagnostics", "./sync-diagnostics.mjs", "testSyncDiagnostics"],
  ["accessibility", "./accessibility.mjs", "testAccessibility"],
  ["context-menus", "./context-menus.mjs", "testContextMenus"],
  ["mobile-actions", "./mobile-actions.mjs", "testMobileActions"],
  ["native-previews", "./native-previews.mjs", "testNativePreviews"],
  ["all-docs", "./all-docs.mjs", "testAllDocs"],
  ["settings-pages", "./settings-pages.mjs", "testSettingsPages"],
  ["native-commands", "./native-commands.mjs", "testNativeCommands"],
  ["workbench-layout", "./workbench-layout.mjs", "testWorkbenchLayout"],
  ["sidebar-tree", "./sidebar-tree.mjs", "testSidebarTree"],
  ["document-header", "./document-header.mjs", "testDocumentHeader"],
  ["workbench-navigation", "./workbench-navigation.mjs", "testWorkbenchNavigation"],
  ["database-discovery", "./database-discovery.mjs", "testDatabaseDiscovery"],
  ["database-interaction", "./database-interaction.mjs", "testDatabaseInteraction"],
  ["database-actions", "./database-actions.mjs", "testDatabaseActions"],
  ["database-changes", "./database-changes.mjs", "testDatabaseChanges"],
  ["database-cells", "./database-cells.mjs", "testDatabaseCells"],
  ["database-settings", "./database-settings.mjs", "testDatabaseSettings"],
  ["native-transfer", "./native-transfer.mjs", "testNativeTransfer"],
  ["clipboard-transfer", "./clipboard-transfer.mjs", "testClipboardTransfer"],
  ["pdf", "./pdf.mjs", "testPDF"],
  ["tools", "./canvas-actions.mjs", "testCanvasActions"],
  ["attachments", "./attachments.mjs", "testAttachments"],
  ["actions", "./block-actions.mjs", "testBlockActions"],
  ["elements", "./canvas-elements.mjs", "testCanvasElements"],
  ["record-review-followup", "./record-review-followup.mjs", "testRecordReviewFollowup"],
  ["record-scope-followup", "./record-scope-followup.mjs", "testRecordScopeFollowup"],
  ["workspace-lifecycle", "./workspace-lifecycle.mjs", "testWorkspaceLifecycle"],
];

export async function editorChecks(page, expect, mobile, fa, touch) {
  let ran = false;
  for (const [name, path, method] of suites) {
    if (!process.argv.includes("--" + name + "-only") &&
        !process.argv.includes("--" + name)) continue;
    // The local desktop shell first opens its last document. Wait until it
    // has mounted before navigating away from that startup destination.
    if (!ran && !mobile && process.argv.includes("--" + name) &&
        !process.argv.includes("--connected") &&
        await page.evaluate(()=>capabilityFixture.workspace().kind==="local")){
      await expect(page.locator("editor-host").first()).toBeVisible({timeout:18000});
    }
    console.log("Checking", name);
    const suite = await import(path);
    if(name==="record-migrations"){
      await suite[method](page, expect, mobile, fa, touch,process.argv.includes("--record-migrations-upgrade"));
    }else await suite[method](page, expect, mobile, fa, touch);
    ran = true;
  }
  return ran;
}
