import { rows } from "@corex/product/queries";
import { Check } from "lucide-react";
import type { Metadata } from "next";
import { ConfirmAction } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { TryPackage } from "@/components/settings/try-package";
import { State } from "@/components/state";
import { demoInstance } from "@/lib/demo";
import { getPackage } from "@/lib/parts";
import { OWNER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { setPart } from "./actions";

const W = words.package;
export const metadata: Metadata = { title: W.title };

/** What a package comes with (set_package). The demo itself has room for many visitors. */
const DEVICES = { basic: 3, business: 10, ngo: 10 };

/** What the business bought, and hiding what nobody uses (FIN-46). */
export default async function PackagePage() {
  const { supabase } = await requireRoles(OWNER);
  const demo = demoInstance() !== null;
  const [{ name, parts, packages }, rules, devices] = await Promise.all([
    getPackage(),
    supabase.from("device_rules").select("most").single().then(rows),
    supabase.rpc("device_list").then(rows),
  ]);
  const used = devices.filter((d) => d.state === "allowed" && !d.closed_at).length;
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        back={{ href: "/settings", label: words.setup.back }}
        sign={<State look="done">{W.names[name]}</State>}
      />
      <div className="grid max-w-5xl items-start gap-4 sm:gap-5 lg:grid-cols-2">
        <Card aria-labelledby="every">
          <CardHead id="every" title={W.basic.title} line />
          <ul className="space-y-2.5 px-4 py-4 sm:px-6">
            {W.basic.parts.map((part) => (
              <li key={part} className="flex gap-2.5">
                <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                {part}
              </li>
            ))}
          </ul>
        </Card>
        <div className="flex flex-col gap-4 sm:gap-5">
          <Card aria-labelledby="parts">
            <CardHead id="parts" title={W.more} line />
            <ul className="divide-y divide-border">
              {parts.map((part) => {
                const { name: title, about } = W.parts[part.id];
                return (
                  <li
                    key={part.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 py-3.5 sm:px-6"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        {title}
                        <State look={part.bought && part.enabled ? "done" : "quiet"}>
                          {!part.bought ? W.notIn : part.enabled ? W.on : W.hidden}
                        </State>
                      </p>
                      <p className="text-[15px] text-muted">
                        {part.bought ? about : `${about}. ${W.from(W.names[part.from])}`}
                      </p>
                    </div>
                    {part.bought && !demo ? (
                      <ConfirmAction
                        action={setPart}
                        fields={{ id: part.id, on: part.enabled ? "no" : "yes" }}
                        triggerLabel={
                          <>
                            {part.enabled ? W.hide : W.show}
                            <span className="sr-only">: {title}</span>
                          </>
                        }
                        title={part.enabled ? W.hideAsk(title) : W.showAsk(title)}
                        description={part.enabled ? W.hideAbout : W.showAbout}
                        confirmLabel={part.enabled ? W.hide : W.show}
                        variant="primary"
                      />
                    ) : null}
                  </li>
                );
              })}
              <li className="px-4 py-3.5 sm:px-6">
                <p className="font-semibold">{W.devices}</p>
                <p className="text-[15px] text-muted">
                  {demo ? W.deviceMost(DEVICES[name]) : W.deviceCount(used, rules.most)}
                </p>
              </li>
            </ul>
          </Card>
          {demo ? (
            <TryPackage now={name} packages={packages} />
          ) : (
            <p className="text-[15px] text-muted">{W.change}</p>
          )}
        </div>
      </div>
    </>
  );
}
