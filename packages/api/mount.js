import { Component as ReactComponent, createElement } from "react";
import { createRoot } from "react-dom/client";
class SlotBoundary extends ReactComponent {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return {
      error: (error instanceof Error && error.message) || String(error),
    };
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
    root.render(createElement(SlotBoundary, null, createElement(Component, props)));
    return { dispose: () => root.unmount() };
  };
}
export function mountLit(tag) {
  return (el, props) => {
    const instance = Object.assign(document.createElement(tag), props);
    el.append(instance);
    return { dispose: () => instance.remove() };
  };
}
