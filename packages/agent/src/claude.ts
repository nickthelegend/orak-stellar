// Asking Claude, from Node only: the API key stays in this process. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import Anthropic from "@anthropic-ai/sdk";
import { MODEL, SYSTEM, TOOLS, type Think } from "./agent.js";

export const KEY = "ANTHROPIC_API_KEY";
export class SetupRequiredError extends Error {
  constructor() {
    super(`Setup required: ${KEY}`);
    this.name = "SetupRequiredError";
  }
}
export const hasKey = () => !!process.env[KEY];

/** The longest conversation this sends, in characters: about 13,000 tokens. With `most` below, it keeps the bill under a known sum. */
export const LONGEST_TALK = 40_000;
/** `most` is how many times this process may ask Claude in all, whatever it is asked to do. */
export function claude(most: number): Think & { left(): number } {
  if (!hasKey()) throw new SetupRequiredError();
  const api = new Anthropic({ apiKey: process.env[KEY], maxRetries: 0 }); // no retry: each one would be another paid call
  let asked = 0;
  const think: Think = async (messages) => {
    if (asked >= most) throw new Error(`This program may ask Claude ${most} times, and it has.`);
    if (JSON.stringify(messages).length > LONGEST_TALK) throw new Error("This conversation is too long. Start a new one.");
    asked++;
    const { content, stop_reason, usage } = await api.messages.create({ model: MODEL, max_tokens: 1500, system: SYSTEM, tools: TOOLS, messages, output_config: { effort: "low" } });
    return { content, stop_reason, usage };
  };
  return Object.assign(think, { left: () => most - asked });
}
