"use client";

import { useState } from "react";
import { Choice } from "./choice";

/** Which money the guest sent the deposit in; only a question when there are two answers. */
export function SentIn({ usual, usd, lrd }: { usual: string; usd: string; lrd: string | null }) {
  const [currency, setCurrency] = useState(usual);
  if (!lrd) return <input type="hidden" name="currency" value={usual} />;
  return (
    <Choice
      name="currency"
      label="You send"
      value={currency}
      onChange={setCurrency}
      options={[
        { value: usual, label: usd },
        { value: "LRD", label: lrd },
      ]}
    />
  );
}
