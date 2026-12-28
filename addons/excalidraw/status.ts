import type { Delivery } from "@hashieh-ext/api";

/** What the header says about shared edits. Null while they are on their way. */
export function deliveryStatus({
  status,
  pending,
  completed,
  savedLocally,
  lastBatchMs,
  error,
}: Delivery) {
  if (status === "saving" || status === "syncing") {
    return null;
  }
  const detail = error ? ` ${error.message}` : "";
  if (status === "offline") {
    return { label: " · Sync retrying", detail };
  }
  if (status === "failed") {
    return {
      label:
        savedLocally < pending + completed
          ? " · Not saved on this device"
          : " · Only on this device",
      detail: `${detail} Export the drawing to keep a copy.`,
    };
  }
  return {
    label: "",
    detail:
      lastBatchMs === null
        ? ""
        : ` Last document sync: ${Math.round(lastBatchMs)} ms.`,
  };
}
