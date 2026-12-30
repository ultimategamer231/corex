export const REMINDER_MODES = ["list", "email", "off"] as const;
export type ReminderMode = (typeof REMINDER_MODES)[number];
