import type { Preset } from "../../lib/types";

/** Reasons that come up again and again, to start a message from. Therapists read them, and nobody on the team knows
 *  which language someone prefers, so each is in both. */
export const PRESET_TEXT: Record<Preset, string> = {
  unreadable:
    "لا يمكننا قراءة أحد المستندات. ارفع صورة أوضح تظهر فيها الأركان الأربعة.\n\nWe can’t read one of the documents. Please upload a clearer picture that shows all four corners.",
  name: "الاسم في طلبك لا يطابق الاسم في المستندات. صحّحه أو ارفع المستند الصحيح.\n\nThe name in your application doesn’t match the documents. Please correct it or upload the right document.",
  number:
    "رقم الترخيص الذي كتبته لا يطابق الرقم المكتوب على الترخيص. راجعه وصحّحه.\n\nThe licence number you entered doesn’t match the one on the licence. Please check it and correct it.",
  ended: "انتهى الترخيص الذي أرسلته. ارفع الترخيص الساري.\n\nThe licence you sent has ended. Please upload the current one.",
  notFound:
    "لم تتمكن النقابة من تأكيد هذا الترخيص لنا، لذا لا يمكننا قبول الطلب.\n\nThe syndicate could not confirm this licence to us, so we can’t accept the application.",
  notEligible:
    "الترخيص الذي أرسلته لا يشمل العلاج النفسي، لذا لا يمكننا قبول الطلب.\n\nThe licence you sent doesn’t cover psychotherapy, so we can’t accept the application.",
};
export const TO_SEND_BACK: Preset[] = ["unreadable", "name", "number", "ended"];
export const TO_REJECT: Preset[] = ["notFound", "notEligible"];
