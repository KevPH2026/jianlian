export type SocialLink = {
  network: string;
  label: string;
  url: string | null;
  note: string;
  source: string;
};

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
  wechatId?: string | null;
  wechatNote?: string;
  whatsappNote?: string;
  socials?: SocialLink[];
  sendChannel: string;
  needContact: boolean;
  suggestKeep: boolean;
  decision: string | null;
  isDemo: boolean;
  productImageUrl: string | null;
  productImageSource: string | null;
  productKeywords: string[];
  productNote: string;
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

export type DeskKind = "reply" | "followup" | "nod" | "waiting" | "needContact" | "booked" | "handedOff";

export type DeskItem = {
  kind: DeskKind;
  brandId: string;
  name: string;
  meta: string;
  title: string;
  subtitle: string;
  email: string | null;
  phone: string | null;
  wechatId: string | null;
  isDemo: boolean;
  sendStatus: string;
  productImageUrl: string | null;
  productKeywords: string[];
  decision: string | null;
  sortOrder: number;
};

export type DeskPayload = {
  reply: DeskItem[];
  followup: DeskItem[];
  nod: DeskItem[];
  waiting: DeskItem[];
  needContact: DeskItem[];
  booked: DeskItem[];
  handedOff: DeskItem[];
  counts: {
    reply: number;
    followup: number;
    nod: number;
    waiting: number;
    needContact: number;
    booked: number;
    handedOff: number;
  };
};

export type View =
  | "start"
  | "desk"
  | "searching"
  | "result"
  | "board"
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
