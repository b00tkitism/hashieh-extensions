import { Subject } from 'rxjs';
import { LifeCycleWatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
import type { BlockComponent, WidgetComponent } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/index";
type ViewUpdateMethod = 'delete' | 'add';
export type ViewUpdatePayload = {
    id: string;
    method: ViewUpdateMethod;
    type: 'block';
    view: BlockComponent;
} | {
    id: string;
    method: ViewUpdateMethod;
    type: 'widget';
    view: WidgetComponent;
};
export declare class ViewStore extends LifeCycleWatcher {
    static readonly key = "viewStore";
    private readonly _blockMap;
    viewUpdated: Subject<ViewUpdatePayload>;
    get views(): BlockComponent<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").BlockModel<object>, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string>[];
    private readonly _fromId;
    private readonly _widgetMap;
    deleteBlock: (node: BlockComponent) => void;
    deleteWidget: (node: WidgetComponent) => void;
    getBlock: (id: string) => BlockComponent | null;
    getWidget: (widgetName: string, hostBlockId: string) => WidgetComponent | null;
    setBlock: (node: BlockComponent) => void;
    setWidget: (node: WidgetComponent) => void;
    walkThrough: (fn: (nodeView: BlockComponent, index: number, parent: BlockComponent) => undefined | null | true, blockId?: string | undefined | null) => void;
    unmounted(): void;
}
export {};
