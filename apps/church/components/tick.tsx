/** One box to tick, with its words as part of what can be pressed. */
export function Tick({
  name,
  value,
  label,
  defaultChecked,
}: {
  name: string;
  /** For several boxes with the same name; "on" when left out. */
  value?: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
      <input
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className="size-[22px] shrink-0 accent-primary"
      />
      {label}
    </label>
  );
}
