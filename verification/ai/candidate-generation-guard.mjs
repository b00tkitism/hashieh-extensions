import assert from 'node:assert/strict';

const installed = new WeakSet();
export const candidateGenerationLimits = Object.freeze({ maxOutputTokens: 2048, maxToolSteps: 4 });
export const candidateGenerationReservation = Object.freeze({ cents: 260, providerRounds: 8, entries: 2 });
const pluginGenerationLimits = Object.freeze({ maxOutputTokens: 2048, maxToolSteps: 1 });
const pluginGenerationReservation = Object.freeze({ cents: 65, providerRounds: 2, entries: 2 });

export function candidateGenerationProfile(mode = 'chat') {
  assert(mode === 'chat' || mode === 'plugin');
  return mode === 'plugin'
    ? { limits: pluginGenerationLimits, reservation: pluginGenerationReservation }
    : { limits: candidateGenerationLimits, reservation: candidateGenerationReservation };
}

export function guardCandidateGenerations(Runtime, report, authorized = () => false, mode = 'chat') {
  const { limits, reservation } = candidateGenerationProfile(mode);
  const prototype = Runtime.prototype;
  assert(!installed.has(prototype));
  const names = ['executeCopilot', 'executeCopilotStream'];
  const methods = names.map(name => ({ name, descriptor: Object.getOwnPropertyDescriptor(prototype, name) }));
  assert(methods.every(({ descriptor }) => descriptor?.writable && typeof descriptor.value === 'function'));
  let entries = 0;
  let denied = 0;
  for (const { name, descriptor } of methods) {
    Object.defineProperty(prototype, name, {
      ...descriptor,
      value: async function boundedGeneration(...arguments_) {
        const [input, steps] = arguments_;
        const tokens = input?.request?.maxTokens;
        const valid = ['chat.default', 'prompt.text', 'prompt.structured'].includes(input?.slot) &&
          Number.isInteger(tokens) && tokens > 0 && tokens <= limits.maxOutputTokens &&
          (name !== 'executeCopilotStream' || Number.isInteger(steps) && steps > 0 && steps <= limits.maxToolSteps);
        if (!authorized() || !valid || entries >= reservation.entries) {
          denied += 1;
          report({ phase: 'candidate-generation-budget', denied: true, entries, denials: denied });
          throw new Error('Candidate generation budget guard denied execution');
        }
        entries += 1;
        report({ phase: 'candidate-generation-budget', allowed: true, entries, maximumOutputTokens: tokens,
          maximumProviderRounds: name === 'executeCopilotStream' ? steps : 1, realNativeDispatch: true });
        return await descriptor.value.apply(this, arguments_);
      },
    });
  }
  installed.add(prototype);
  return () => ({ entries, denied });
}
