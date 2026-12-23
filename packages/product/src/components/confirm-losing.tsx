/**
 * Asks before records that have not reached the server are deleted from this device
 * (SPEC.md 10.2). True when there are none, or when the person goes ahead.
 */
export function confirmLosing(count: number, action: "Signing out" | "Changing roles"): boolean {
  if (count === 0) return true;
  const one = count === 1;
  return window.confirm(
    `${count} ${one ? "record has" : "records have"} not reached the server yet. ${action} deletes ${one ? "it" : "them"} from this device. Continue?`,
  );
}
