import { classify } from "./classify";
import { makeEngine } from "./engine";
import { send } from "./mailer";
import { memoryStore } from "./store";

// shortcut: state lives in server memory, so it is lost on restart and not shared between serverless instances. Swap memoryStore for a Postgres store before real use.
const g = globalThis as unknown as { __engine?: ReturnType<typeof makeEngine> };
export const engine = (g.__engine ??= makeEngine({
  store: memoryStore(),
  send,
  classify,
  reminderAfterSec: Number(process.env.REMINDER_AFTER_SEC) || 1800,
}));
