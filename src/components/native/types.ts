export type Brand = {
  id: string;
  name: string;
  meta: string;
  who: string;
  why: string;
  sources: string[];
  contactHint: string;
  email: string | null;
  phone: string | null;
  whatsappStatus: string;
  sendChannel: string;
  needContact: boolean;
  suggestKeep: boolean;
  decision: string | null;
  isDemo: boolean;
  draftSubject: string;
  draftBody: string;
  draftEvidence: string[];
  sendStatus: string;
  dryRun: boolean;
  replyFrom?: string;
  replySnippet?: string;
  replyRead?: string;
  replyDraft?: string;
  followupBody?: string;
  bookingNote?: string;
  handoffBrief?: string;
  sortOrder: number;
};

export type RunPayload = {
  runId: string;
  query: string;
  sourceMode: string;
  notice: string;
  judgment: string;
  whyNote: string;
  brands: Brand[];
  focusBrandId?: string | null;
};

export type PendingItem = {
  kind: string;
  brandId: string;
  title: string;
  subtitle: string;
  isDemo: boolean;
};

export type View =
  | "start"
  | "searching"
  | "result"
  | "swipe"
  | "summary"
  | "letter"
  | "waiting"
  | "reply"
  | "followup"
  | "book"
  | "handoff"
  | "empty"
  | "wa_launch";

export type SendChannel = "email" | "whatsapp";
