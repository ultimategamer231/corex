"use client";

import { Input } from "@corex/ui/components/input";
import { useEffect, useState } from "react";
import { allowDevice } from "@/app/(app)/device/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { BOOKS_CHANGED, type Device, getNews, readDevice, startDevice } from "@/lib/books/device";
import { words } from "@/words";
import { BooksView } from "./books-view";

const W = words.device;

/** The copy on this device, or the question whether it should keep one. */
export function DeviceStart({
  known,
  mayAllow,
  userId,
}: {
  known: boolean;
  mayAllow: boolean;
  userId: string;
}) {
  const [id] = useState(() => crypto.randomUUID());
  // Undefined until the storage of this browser was read.
  const [device, setDevice] = useState<Device | null>();
  useEffect(() => {
    const look = () => void readDevice().then(setDevice, () => setDevice(null));
    look();
    window.addEventListener(BOOKS_CHANGED, look);
    return () => window.removeEventListener(BOOKS_CHANGED, look);
  }, []);

  if (known && device === undefined) return <div aria-busy="true" className="min-h-40" />;
  if (known && device) return <BooksView userId={userId} />;
  if (!mayAllow) return <Card className="max-w-2xl p-6 text-muted">{W.onlyOwner}</Card>;
  return (
    <Card className="max-w-2xl p-6">
      <h2 className="font-display text-[19px] font-bold">{W.allow}</h2>
      <p className="mt-1 mb-5 text-muted">{W.allowAbout}</p>
      <ActionForm
        action={async (previous, form) => {
          const state = await allowDevice(previous, form);
          const { id: made, name, series } = state.data ?? {};
          if (!made || !name || !series) return state;
          await startDevice({ id: made, name, series, user: userId });
          await getNews(userId);
          return state;
        }}
        resetOnSuccess={false}
        aria-label={W.allow}
      >
        <input type="hidden" name="id" value={id} />
        <FormField name="name" label={W.name} hint={W.nameHint} required>
          <Input maxLength={60} autoComplete="off" />
        </FormField>
        <div>
          <SubmitButton variant="accent" pendingLabel={W.allowing}>
            {W.allow}
          </SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}
