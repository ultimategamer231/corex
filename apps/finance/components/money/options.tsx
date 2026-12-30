export type Choice = { id: string; name: string };

/** The choices of a list. Not in a client file, so pages can use it too. */
export const options = (list: readonly Choice[]) =>
  list.map((c) => (
    <option key={c.id} value={c.id}>
      {c.name}
    </option>
  ));
