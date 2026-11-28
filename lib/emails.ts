import type { Creator, Invite } from "./types";
import type { Status } from "./negotiate";

export type Mail = { to: string; subject: string; body: string };
export type CreatorAction =
  | { kind: "offer"; fee: number }
  | { kind: "counter"; fee: number }
  | { kind: "propose"; fee: number }
  | { kind: "confirm"; fee: number }
  | { kind: "clarify" }
  | { kind: "reminder" }
  | { kind: "decline" };

// Every creator subject starts with the invite ID so both sides can find the thread.
export function creatorEmail(inv: Invite, c: Creator, a: CreatorAction): Mail {
  const tag = `[${inv.id}]`;
  const hi = `Hi ${c.name.split(" ")[0] || "there"},\n\n`;
  const bye = "\n\nThanks,\nGlowleaf";
  const brief = `Campaign: ${inv.campaign}\nDeliverables: ${inv.deliverables}\nPost by: ${inv.deadline}`;
  switch (a.kind) {
    case "offer":
      return { to: c.email, subject: `${tag} Collaboration offer: ${inv.campaign}`, body: `${hi}We would love to work with you.\n\n${brief}\nFee: ${a.fee}\n\nWould you be happy to go ahead at this fee? Just reply with your answer.${bye}` };
    case "counter":
      return { to: c.email, subject: `${tag} Re: ${inv.campaign}`, body: `${hi}Thank you for coming back to us. The most we can offer is ${a.fee}.\n\nIf that works for you, please reply yes.${bye}` };
    case "propose":
      return { to: c.email, subject: `${tag} Re: ${inv.campaign}`, body: `${hi}Yes, we can do ${a.fee}.\n\nPlease reply yes to confirm, and we will lock it in.${bye}` };
    case "confirm":
      return { to: c.email, subject: `${tag} Confirmed: ${inv.campaign}`, body: `${hi}Great, it is agreed at a fee of ${a.fee}.\n\n${brief}${bye}` };
    case "clarify":
      return { to: c.email, subject: `${tag} Re: ${inv.campaign}`, body: `${hi}Sorry, we were not sure what you meant. Could you tell us if you are happy to go ahead, and at which fee?${bye}` };
    case "reminder":
      return { to: c.email, subject: `${tag} Reminder: ${inv.campaign}`, body: `${hi}A quick reminder about our offer for ${inv.campaign}. Could you let us know if you are interested?${bye}` };
    case "decline":
      return { to: c.email, subject: `${tag} Re: ${inv.campaign}`, body: `${hi}Thank you for your time. We are sorry we could not agree this time, and we hope to work together in future.${bye}` };
  }
}

export const escalationEmail = (inv: Invite, c: Creator, reply: string): Mail => ({
  to: inv.managerEmail,
  subject: `ESCALATION [${inv.id}]`,
  body: `${c.name} (${c.email}) asked for something the brief does not cover (exclusivity or reuse of their content). We have not agreed or refused. Your decision, please.\n\nInvitation: ${inv.id} (${inv.campaign})\n\nTheir reply:\n${reply}`,
});

export const summaryLine = (id: string, status: Status, fee: number | null) => `${id} | ${status} | ${fee ?? "-"}`;

export const summaryEmail = (to: string, lines: string[]): Mail => ({ to, subject: "Creator outreach summary", body: lines.join("\n") });

export const errorEmail = (to: string, errors: string[]): Mail => ({
  to,
  subject: "Creator outreach: problem with your file",
  body: `We could not start this campaign because of these problems with the Excel file. Nothing has been sent to any creator.\n\n${errors.map((e) => `- ${e}`).join("\n")}\n\nPlease fix the file and upload it again.`,
});
