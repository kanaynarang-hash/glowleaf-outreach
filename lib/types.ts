export type Creator = { id: string; name: string; email: string; niche: string; standardFee: number; maxFee: number };
export type Invite = { id: string; creatorId: string; campaign: string; deliverables: string; deadline: string; managerEmail: string };
