import type { ComponentType } from "react";
import type { Disposable } from "./common.js";

export type Mount<Props = Record<string, unknown>> = (
  el: HTMLElement,
  props: Props,
) => Disposable;
export function mountReact<Props extends object>(
  component: ComponentType<Props>,
): Mount<Props>;
export function mountLit<Props extends object>(tag: string): Mount<Props>;
