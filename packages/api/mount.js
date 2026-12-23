import { Component as ReactComponent, createElement } from "react";
import { createRoot } from "react-dom/client";
class SlotBoundary extends ReactComponent {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return {
      error: (error instanceof Error && error.message) || String(error),
    };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.error
      ? createElement("aside", { role: "alert" }, this.state.error)
      : this.props.children;
  }
}
export function mountReact(Component) {
  return (el, props) => {
    const root = createRoot(el);
    let failed = false;
    const onError = () => {
      failed = true;
    };
    const render = (next) =>
      root.render(
        createElement(
          SlotBoundary,
          { onError },
          createElement(Component, next),
        ),
      );
    render(props);
    return {
      update(next) {
        // React removed the failed component. Only a new mount can show it.
        if (failed) {
          return false;
        }
        render(next);
      },
      dispose: () => root.unmount(),
    };
  };
}

const tags = new WeakMap();
let nextTag = 0;
export function defineElement(ElementClass) {
  let tag = tags.get(ElementClass);
  if (!tag) {
    // The registry is shared by all plugins and never forgets a name.
    do {
      tag = `affine-ext-view-${nextTag++}`;
    } while (customElements.get(tag));
    // A class can have one name only, so leave the author's class unnamed.
    customElements.define(tag, class extends ElementClass {});
    tags.set(ElementClass, tag);
  }
  return tag;
}
export function mountLit(element) {
  return (el, props) => {
    const tag = typeof element === "string" ? element : defineElement(element);
    const instance = document.createElement(tag);
    let shown = {};
    const update = (next) => {
      // A prop that is no longer passed must not keep its last value.
      for (const key of Object.keys(shown)) {
        if (!Object.hasOwn(next, key)) {
          instance[key] = undefined;
        }
      }
      Object.assign(instance, next);
      shown = next;
    };
    update(props);
    el.append(instance);
    return { update, dispose: () => instance.remove() };
  };
}
