import type { AIErrorCode } from "@hashieh-ext/api";

/**
 * What a person can do about each failure. The type makes the compiler name a
 * code that is missing here.
 */
export const messages: Record<AIErrorCode, string> = {
  cancelled: "Stopped.",
  offline: "You are offline. Try again when you are connected.",
  unavailable: "Sign in to a server with AI to use this.",
  permission_denied:
    "AI is not allowed here. Check this plugin's permissions and your account.",
  quota: "Your AI allowance is used up.",
  rate_limited: "Too many requests. Wait a moment.",
  timeout: "The model took too long. Try again.",
  transport: "The server could not be reached. Try again.",
  provider: "The AI provider failed. Try again.",
  filtered: "The provider refused to answer this.",
  invalid_output: "The answer could not be read. Try again.",
  invalid_request: "This question cannot be sent.",
  limit_exceeded: "Too long. Ask about less text.",
  stale_context: "You changed notes or accounts. Ask again.",
  busy: "Two requests are running. Wait for one to finish.",
  tool_unavailable: "That action is not available any more.",
  invalid_schema: "This plugin asked for something it cannot read.",
  duplicate_request: "That request was already sent.",
  stale_proposal: "The note changed. Ask for the change again.",
  conflict: "The note changed meanwhile. Ask again.",
  tool_failed: "The action failed.",
};
