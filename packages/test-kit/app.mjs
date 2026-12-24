// The app's own workspace over the device of an editor: with a page, `ctx.docs`
// creates, lists and organises notes through the services that the app uses.

const metadata = { id: "workspace", flavour: "local" };

export function createAppWorkspace({ platform, device, join, configure }) {
  const app = platform.app;
  const framework = new app.Framework();
  app.configureCommonModules(framework);
  app.configureBrowserWorkbenchModule(framework);
  app.configureLocalStorageStateStorageImpls(framework);
  framework.override(app.EditorSettingProvider, {
    watchAll: () => new app.LiveData({}),
  });
  let rootGuid;
  framework.scope(app.WorkspaceScope).override(app.WorkspaceEngineService, {
    engine: {
      doc: {
        ...device.engine.doc,
        connectDoc(doc) {
          if (doc.guid !== rootGuid) device.connect(doc);
        },
        // The app's services compose this with other streams.
        docState$: (id) =>
          new app.Observable((subscriber) => {
            const watch = device.engine.doc
              .docState$(id)
              .subscribe((v) => subscriber.next(v));
            return () => watch.unsubscribe();
          }),
        async waitForDocReady() {},
      },
      usesWorkspaceState: false,
      indexer: {
        docTitles$: new app.LiveData({}),
        addPriority: () => () => {},
      },
      awareness: { connectAwareness: join },
      blob: {
        ...device.engine.blob,
        registerSource: async () => {},
        unregisterSource: async () => {},
      },
      canGracefulStop: true,
    },
  });
  // What the plugins that are on add to the framework, as at app start.
  configure?.(framework);
  const root = framework.provider();
  const scope = root.createScope(app.WorkspaceScope, {
    openOptions: { metadata },
    engineWorkerInitOptions: { local: {}, remotes: {} },
  });
  const { workspace } = scope.get(app.WorkspaceService);
  // As the app keeps the open workspace: services that open it find this one.
  const { pool } = root.get(app.WorkspaceRepositoryService);
  const reference = pool.put(app.workspaceMetadataKey(metadata), workspace);
  rootGuid = workspace.rootYDoc.guid;
  device.root.destroy();
  device.root = workspace.rootYDoc;
  const collection = workspace.docCollection;
  return {
    workspace,
    collection,
    scope,
    services: {
      documents: app.documentServices(),
      organisation: app.organisationServices(),
    },
    dispose() {
      reference.release();
      scope.dispose();
    },
  };
}
