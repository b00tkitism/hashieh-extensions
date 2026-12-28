import { DisposableGroup } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/disposable/index";
import { Subject } from 'rxjs';
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/std-scope";
import { LifeCycleWatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/lifecycle-watcher";
export declare class EditorLifeCycleExtension extends LifeCycleWatcher {
    readonly std: BlockStdScope;
    static key: string;
    disposables: DisposableGroup;
    readonly slots: {
        created: Subject<void>;
        mounted: Subject<void>;
        rendered: Subject<void>;
        unmounted: Subject<void>;
    };
    constructor(std: BlockStdScope);
    created(): void;
    mounted(): void;
    rendered(): void;
    unmounted(): void;
}
