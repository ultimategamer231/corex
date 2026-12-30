export type Choice = {
  id: string;
  name: string;
  /** The heading it stands under, after everything without one. */
  group?: string;
};

const one = (c: Choice) => (
  <option key={c.id} value={c.id}>
    {c.name}
  </option>
);

/** An account with its currency, unless the name says it already. */
export const withCurrency = (a: { name: string; currency: string }) =>
  a.name.includes(a.currency) ? a.name : `${a.name} (${a.currency})`;

/** The choices of a list. Not in a client file, so pages can use it too. */
export const options = (list: readonly Choice[]) => {
  const groups = [...new Set(list.flatMap((c) => c.group ?? []))];
  return [
    ...list.filter((c) => !c.group).map(one),
    ...groups.map((group) => (
      <optgroup key={group} label={group}>
        {list.filter((c) => c.group === group).map(one)}
      </optgroup>
    )),
  ];
};
