import type { ReminderRecurrence } from "./types";

const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

const RECURRENCE_LABELS: Record<ReminderRecurrence, string> = {
  once: "ครั้งเดียว",
  weekly: "รายสัปดาห์",
  monthly: "รายเดือน",
  yearly: "รายปี",
};

export function formatRecurrenceLabel(recurrence: ReminderRecurrence): string {
  return RECURRENCE_LABELS[recurrence] ?? recurrence;
}

function parseIsoDateUtc(isoDate: string): number | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(isoDate);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function formatDueStatus(nextDueDateIso: string, todayIso: string): string {
  const dueMs = parseIsoDateUtc(nextDueDateIso);
  const todayMs = parseIsoDateUtc(todayIso);
  if (dueMs === null || todayMs === null) return nextDueDateIso;

  const diffDays = Math.round((dueMs - todayMs) / 86_400_000);
  if (diffDays < 0) return `เกินกำหนด ${Math.abs(diffDays)} วัน`;
  if (diffDays === 0) return "ครบกำหนดวันนี้";
  if (diffDays === 1) return "ครบกำหนดพรุ่งนี้";
  return `อีก ${diffDays} วัน`;
}

export function formatThaiDate(isoDate: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthName = THAI_SHORT_MONTHS[Number(match[2]) - 1];
  const day = Number(match[3]);
  const beShort = String((year + 543) % 100).padStart(2, "0");
  return `${day} ${monthName} ${beShort}`;
}
