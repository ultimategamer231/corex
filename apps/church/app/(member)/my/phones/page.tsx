import { date } from "@corex/product/format";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Card } from "@corex/ui/components/card";
import type { Metadata } from "next";
import { requireMe } from "@/lib/my";
import { closePhone } from "../../actions";

export const metadata: Metadata = { title: "My phones" };

export default async function MyPhonesPage() {
  const me = await requireMe();
  return (
    <>
      <div>
        <h1 className="font-display text-[26px] leading-tight font-extrabold break-words">
          {me.first_name} {me.last_name}
        </h1>
        <p className="text-[15px] text-ink-soft">{me.number}</p>
      </div>
      <Card className="p-4">
        <h2 className="text-lg font-bold">Phones with my page</h2>
        <p className="text-[15px] text-ink-soft">
          Close a phone you lost or gave away. Do you see one you do not know? Close it and tell the
          church office.
        </p>
        <ul className="mt-2 flex flex-col divide-y divide-border-subtle">
          {me.phones.map((p) => {
            const here = p.id === me.phone_id;
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-semibold">{here ? `${p.label}, this one` : p.label}</p>
                  <p className="text-sm text-ink-soft">
                    Since {date(p.opened_on)}. Giving is {p.giving_open ? "open" : "closed"}.
                  </p>
                </div>
                <ConfirmAction
                  action={closePhone}
                  fields={{ phone: p.id }}
                  triggerLabel={
                    <>
                      Close
                      <span className="sr-only">
                        {" "}
                        {here ? "this phone" : `the ${p.label} of ${date(p.opened_on)}`}
                      </span>
                    </>
                  }
                  title={here ? "Close your page on this phone?" : "Close your page on that phone?"}
                  description="You stay a member and nothing is lost. To open it again, ask the church office for a new link."
                  confirmLabel="Close it"
                />
              </li>
            );
          })}
        </ul>
      </Card>
      <p className="px-1 text-[15px] text-ink-soft">
        Is your name, phone number or address wrong? Tell the church office. They change it for you.
      </p>
    </>
  );
}
