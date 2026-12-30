import type {
  AuditEntry,
  BookingStatus,
  CancelledBy,
  Danger,
  Decision,
  DisputeReason,
  DisputeStatus,
  Gender,
  Language,
  Outcome,
  OwnSlot,
  Profession,
  Role,
  Specialty,
  SentMessage,
  Track,
  VerificationStatus,
} from "../lib/types";

// Invented people. Nothing here ships in the production build.
type Words = { en: string; ar: string };
export type DemoTherapist = {
  id: string;
  user: string;
  name: Words;
  bio: Words;
  profession: Profession;
  licence: string;
  specialties: Specialty[];
  languages: Language[];
  gender: Gender | null;
  years: number;
  price: number;
  status: VerificationStatus;
  rejection: string | null;
  docs: { syndicate_id: boolean; license: boolean };
  opened: string[];
  submitted: string | null;
  reviewed: { at: string; by: string } | null;
  licenceChecked: string | null;
  licenceUntil: string | null;
  pending: Record<string, string | number | null> | null;
  history: AuditEntry[];
};
export type DemoMessage = SentMessage & Decision & { booking: string; urgent?: boolean };
export type DemoUser = {
  id: string;
  alias: string;
  password: string;
  role: Role;
  track: Track;
  contact?: string;
  pubkeyHash?: string;
  wordsChangedAt?: string;
  consented?: boolean;
  wordsMissing?: boolean;
  noBooking?: boolean;
  factor?: "pending" | "on";
  /** Unused backup codes. */
  codes?: string[];
  messages?: DemoMessage[];
};
export type DemoBooking = {
  id: string;
  slot: string;
  user: string;
  status: BookingStatus;
  lockUntil: string;
  price: number;
  paidAt?: number;
  refundAt?: number;
  cancelledBy?: CancelledBy;
  attended?: boolean;
  extended?: boolean;
  cancelledLate?: boolean;
  takeaway?: { text: string; at: string };
};
export type DemoDispute = Decision & {
  id: string;
  booking: string;
  reason: DisputeReason;
  note: string;
  status: DisputeStatus;
  created_at: string;
};
export type DemoSafety = Decision & {
  id: string;
  booking: string;
  kind: "conduct" | "urgent_concern";
  severe?: boolean;
  dangers?: Danger[];
  outcome?: Outcome;
  note: string;
  created_at: string;
};
export type DemoLog = {
  at: string;
  by: string;
  action: string;
  reason: string | null;
  target_type: string;
  target_id: string;
  client_alias?: string;
  message?: string;
};
export type DemoPayout = { key: string; therapist: string; amount_piasters: number; requested_at: string };
export type DemoState = {
  users: DemoUser[];
  therapists: DemoTherapist[];
  slots: (OwnSlot & { therapist: string })[];
  bookings: DemoBooking[];
  disputes: DemoDispute[];
  safety: DemoSafety[];
  pending: Record<string, { user?: DemoUser; contact?: string }>;
  payouts: DemoPayout[];
  confirmed: Record<string, number>;
  log: DemoLog[];
};

const PROFESSION: Record<string, Profession> = { omar: "psychiatrist", hana: "counsellor" };
const T = (
  id: string,
  en: string,
  ar: string,
  specialties: Specialty[],
  languages: Language[],
  gender: Gender,
  years: number,
  egp: number,
  bioEn: string,
  bioAr: string,
  status: VerificationStatus = "VERIFIED",
): DemoTherapist => ({
  id,
  user: `u-${id}`,
  name: { en, ar },
  bio: { en: bioEn, ar: bioAr },
  specialties,
  languages,
  gender,
  years,
  price: egp * 100,
  status,
  rejection: null,
  profession: PROFESSION[id] ?? "psychologist",
  licence: `PSY-${2000 + years * 137}`,
  docs: { syndicate_id: true, license: true },
  opened: [],
  submitted: null,
  reviewed: null,
  licenceChecked: null,
  licenceUntil: null,
  pending: null,
  history: [],
});

const THERAPISTS: DemoTherapist[] = [
  T(
    "layla",
    "Dr. Layla Samir",
    "د. ليلى سمير",
    ["anxiety", "stress"],
    ["ar", "en"],
    "female",
    9,
    600,
    "I work with people whose worry has started making decisions for them. We begin with what a normal week looks like, then practise small, specific changes between sessions.",
    "أعمل مع من صار القلق يتخذ القرارات بدلًا منهم. نبدأ بشكل الأسبوع المعتاد، ثم نجرّب تغييرات صغيرة ومحددة بين الجلسات.",
  ),
  T(
    "omar",
    "Dr. Omar Nabil",
    "د. عمر نبيل",
    ["depression", "grief", "trauma"],
    ["ar", "en"],
    "male",
    14,
    900,
    "After a loss, or a long flat stretch, talking can feel like one more task. I keep the pace slow and the goals small until there is energy for more.",
    "بعد الفقد أو فترة طويلة من الفتور قد يبدو الكلام عبئًا إضافيًا. أحافظ على إيقاع هادئ وأهداف صغيرة إلى أن تعود الطاقة.",
  ),
  T(
    "mariam",
    "Dr. Mariam Fathy",
    "د. مريم فتحي",
    ["relationships", "family"],
    ["ar"],
    "female",
    11,
    700,
    "I help people have the conversation they keep postponing: with a partner, a parent, or themselves.",
    "أساعد الناس على خوض الحديث الذي يؤجلونه: مع شريك الحياة أو أحد الوالدين أو مع أنفسهم.",
  ),
  T(
    "youssef",
    "Dr. Youssef Adel",
    "د. يوسف عادل",
    ["stress", "other"],
    ["ar", "en"],
    "male",
    4,
    350,
    "Mostly students and people early in their careers. Practical, structured sessions with something to try each week.",
    "معظم من أعمل معهم طلاب أو في بداية حياتهم المهنية. جلسات عملية ومنظمة، وفي كل أسبوع شيء جديد نجرّبه.",
  ),
  T(
    "nadine",
    "Dr. Nadine Hakim",
    "د. نادين حكيم",
    ["trauma", "anxiety"],
    ["en"],
    "female",
    7,
    800,
    "Trauma-focused work at a pace you control. You never have to describe anything you do not want to.",
    "عمل متخصص في الصدمات بالإيقاع الذي تختاره. لن يُطلب منك وصف أي شيء لا ترغب في وصفه.",
  ),
  T(
    "hana",
    "Dr. Hana Zaki",
    "د. هنا زكي",
    ["family", "stress"],
    ["ar"],
    "female",
    6,
    500,
    "Family work, mostly with parents of teenagers.",
    "أعمل مع الأسر، وغالبًا مع آباء وأمهات المراهقين.",
    "UNDER_REVIEW",
  ),
];

const HOUR = 3_600_000;
export const PASSWORD = "demo-password";

export function freshState(now = Date.now()): DemoState {
  const at = (days: number, hour: number, min = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(hour, min, 0, 0);
    return d.getTime();
  };
  const slots: DemoState["slots"] = [];
  const slot = (therapist: string, start: number, status: OwnSlot["status"]) => {
    const s = {
      id: `s-${slots.length + 1}`,
      therapist,
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + 50 * 60_000).toISOString(),
      status,
    };
    slots.push(s);
    return s.id;
  };
  const book = (id: string, user: string, slotId: string, status: BookingStatus): DemoBooking => ({
    id,
    slot: slotId,
    user,
    status,
    lockUntil: new Date(now).toISOString(),
    price: THERAPISTS.find((t) => t.id === slots.find((s) => s.id === slotId)!.therapist)!.price,
  });

  // One session that is open right now, so the room can be tried at any hour.
  const started = Math.floor((now - 4 * 60_000) / 300_000) * 300_000;
  const attended = (b: DemoBooking): DemoBooking => ({ ...b, attended: true });
  const bookings = [
    book("b-now", "u-client", slot("layla", started, "BOOKED"), "IN_PROGRESS"),
    book("b-soon", "u-client", slot("omar", at(3, 18), "BOOKED"), "PAID_ESCROW"),
    {
      ...attended(book("b-done", "u-client", slot("layla", now - 26 * HOUR, "BOOKED"), "COMPLETED")),
      takeaway: {
        text: "Before you answer a message that worries you, wait ten minutes and write down what you expect to happen. Bring two of these to our next session.",
        at: new Date(now - 24 * HOUR).toISOString(),
      },
    },
    book("b-other", "u-other", slot("layla", at(2, 11), "BOOKED"), "PAID_ESCROW"),
    attended(book("b-old", "u-other", slot("layla", now - 30 * HOUR, "BOOKED"), "COMPLETED")),
    book("b-near", "u-other", slot("mariam", now + 5 * HOUR, "BOOKED"), "PAID_ESCROW"),
    book("b-missed", "u-other", slot("layla", now - 75 * HOUR, "BOOKED"), "NO_SHOW_PATIENT"),
    attended(book("b-paid", "u-client", slot("layla", now - 100 * HOUR, "BOOKED"), "COMPLETED")),
  ];
  THERAPISTS.filter((t) => t.status === "VERIFIED").forEach((t, i) => {
    for (let d = 0; d < 9; d++)
      for (const h of [
        [10, 12, 17],
        [11, 16, 19],
        [13, 18, 20],
      ][(d + i) % 3]) {
        const start = at(d + 1 + (i % 2), h);
        if (!slots.some((s) => s.therapist === t.id && Math.abs(Date.parse(s.starts_at) - start) < HOUR)) slot(t.id, start, "OPEN");
      }
  });
  const ago = (hours: number) => new Date(now - hours * HOUR).toISOString();
  const open = { resolved_at: null, resolved_by: null, resolution: null };
  const therapists = structuredClone(THERAPISTS);
  for (const t of therapists) {
    t.submitted = ago(t.status === "UNDER_REVIEW" ? 27 : 900);
    if (t.status !== "VERIFIED") continue;
    t.reviewed = { at: ago(880), by: "demo-admin" };
    t.licenceChecked = ago(880);
    t.licenceUntil = new Date(now + (t.id === "omar" ? 18 : 700) * 24 * HOUR).toISOString().slice(0, 10);
    t.history = [{ at: ago(880), by: "demo-admin", action: "verified", reason: null }];
  }
  return {
    users: [
      { id: "u-client", alias: "quiet-river-4821", password: PASSWORD, role: "PATIENT", track: "ANONYMOUS", consented: true },
      {
        id: "u-other",
        alias: "olive-sparrow-7702",
        password: PASSWORD,
        role: "PATIENT",
        track: "ANONYMOUS",
        consented: true,
        messages: [
          {
            ...open,
            id: "m-1",
            booking: "b-old",
            to: "client",
            text: "Thank you for telling us. Did the call go on for more than a few minutes?",
            sent_at: ago(16),
            read_at: ago(6),
            reply: "About ten minutes. I didn’t know whether I should wait or leave.",
            replied_at: ago(5),
            urgent: true,
          },
        ],
      },
      { id: "u-admin", alias: "demo-admin", password: PASSWORD, role: "ADMIN", track: "VERIFIED" },
      ...therapists.map((t): DemoUser => ({ id: t.user, alias: `dr-${t.id}`, password: PASSWORD, role: "THERAPIST", track: "VERIFIED" })),
    ],
    therapists,
    slots,
    bookings,
    pending: {},
    confirmed: {},
    log: [],
    disputes: [
      {
        ...open,
        id: "d-1",
        booking: "b-old",
        reason: "technical_failure",
        note: "The sound cut out for most of the second half.",
        status: "OPEN",
        created_at: ago(20),
      },
    ],
    safety: [
      {
        ...open,
        id: "sr-1",
        booking: "b-old",
        kind: "conduct",
        note: "They arrived late and took a phone call while I was talking.",
        created_at: ago(19),
      },
    ],
    payouts: [{ key: "seed", therapist: "layla", amount_piasters: 40_000, requested_at: ago(48) }],
  };
}
