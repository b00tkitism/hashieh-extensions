import { type Signal } from '@preact/signals-core';
import { Subject } from 'rxjs';
import type { Text } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/reactive/index";
import type { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/store/store";
import type { YBlock } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/types";
import type { BlockSchemaType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/zod";
type SignaledProps<Props> = Props & {
    [P in keyof Props & string as `${P}$`]: Signal<Props[P]>;
};
declare const modelLabel: unique symbol;
export declare class BlockModel<Props extends object = object> {
    private readonly _children;
    private _store;
    private readonly _childModels;
    private readonly _onCreated;
    private readonly _onDeleted;
    childMap: import("@preact/signals-core").ReadonlySignal<Map<string, number>>;
    created: Subject<void>;
    deleted: Subject<void>;
    id: string;
    schema: BlockSchemaType;
    isEmpty(): boolean;
    /**
     * Whether editor commands skip this block, because the user sees no block
     * here: its plugin is absent, see `UnknownBlockModel`, or {@link isFrame}.
     */
    get isUnknown(): boolean;
    /**
     * Whether this block only puts a frame around the text of its parent. For the
     * user, the two are the line with that text. See `Store.getMirror`.
     */
    get isFrame(): boolean;
    keys: string[];
    [modelLabel]: Props;
    pop: (prop: keyof Props & string) => void;
    propsUpdated: Subject<{
        key: string;
    }>;
    stash: (prop: keyof Props & string) => void;
    get text(): Text | undefined;
    set text(text: Text);
    yBlock: YBlock;
    _props: SignaledProps<Props>;
    get props(): SignaledProps<Props>;
    get flavour(): string;
    get version(): number;
    get children(): BlockModel<object>[];
    get store(): Store;
    set store(doc: Store);
    get parent(): BlockModel<object> | null;
    get role(): string;
    constructor();
    dispose(): void;
    /** The first child a user can see. Blocks of an absent plugin are skipped. */
    firstChild(): BlockModel | null;
    /** The last descendant a user can see. See {@link firstChild}. */
    lastChild(): BlockModel | null;
    [Symbol.dispose](): void;
}
export {};
