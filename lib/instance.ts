import { classify } from "./classify";
import { makeEngine } from "./engine";
import { send } from "./mailer";
import { pgStore } from "./pgstore";
import { memoryStore } from "./store";

// With DATABASE_URL the state lives in Postgres (Neon); without it, in server memory (lost on restart, local use only).
const g = globalThis as unknown as { __engine?: ReturnType<typeof makeEngine> };
export const engine = (g.__engine ??= makeEngine({
  store: process.env.DATABASE_URL ? pgStore(process.env.DATABASE_URL, process.env.DB_TABLE) : memoryStore(),
  send,
  classify,
  reminderAfterSec: Number(process.env.REMINDER_AFTER_SEC) || 1800,
  aiDailyCap: process.env.LLM_DAILY_CALLS ? Number(process.env.LLM_DAILY_CALLS) : 300, // "0" switches the AI off
}));
