/**
 * Features that no demo can show, each with the reason in plain words. The
 * panel lists them, and test/showcase.test.mjs accepts them as covered.
 */
export const exceptions: Record<string, string> = {
  "AIWorkspaceReadTool.editor":
    "An action for the whole workspace has no view of a note, so nothing can be set here.",
  "AIWorkspaceReadTool.dependsOn":
    "An action for the whole workspace does not depend on one note, so nothing can be set here.",
  "AIEditTool.outputSchema":
    "The app knows what a proposed change looks like, so a plugin leaves this out.",
  "AIActionTool.outputSchema":
    "The app knows what a proposed action looks like, so a plugin leaves this out.",
};
