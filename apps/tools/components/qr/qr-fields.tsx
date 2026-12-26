"use client";

import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { Contact, Globe, Mail, MessageCircle, Phone, Type, Wifi } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Choice } from "@/components/choice";
import { PhoneField } from "@/components/phone-field";
import { type QrKind, qrKindList, qrKinds } from "@/content/qr";
import { useDeviceWord } from "@/lib/device";
import { readPhone, showPhone } from "@/lib/phone";
import type { Content, Field as Name } from "@/lib/qr/content";
import { limits, type QrDraft } from "@/lib/qr/draft";

const icons: Record<QrKind, ReactNode> = {
  website: <Globe aria-hidden="true" />,
  whatsapp: <MessageCircle aria-hidden="true" />,
  call: <Phone aria-hidden="true" />,
  text: <Type aria-hidden="true" />,
  wifi: <Wifi aria-hidden="true" />,
  contact: <Contact aria-hidden="true" />,
  email: <Mail aria-hidden="true" />,
};
const kindOptions = qrKindList.map((value) => ({
  value,
  name: qrKinds[value].name,
  icon: icons[value],
}));

export type Change = (change: Partial<QrDraft>) => void;

export function KindChoice({ value, change }: { value: QrKind; change: Change }) {
  return (
    <Choice
      label="What should the code open?"
      options={kindOptions}
      value={value}
      onChange={(kind) => change({ kind })}
      className="sm:grid-cols-4"
    />
  );
}

const optional = <span className="font-normal text-muted"> (optional)</span>;

/** The boxes for what stands in the code. Faults show after leaving a box, not while typing. */
export function QrFields({
  draft,
  change,
  errors,
}: {
  draft: QrDraft;
  change: Change;
  errors: Content["errors"];
}) {
  const device = useDeviceWord();
  const [left, setLeft] = useState<ReadonlySet<Name>>(new Set());
  const leave = (name: Name) => () => setLeft((before) => new Set(before).add(name));
  const fault = (name: Name, value: string) =>
    left.has(name) && value.trim() ? errors[name] : undefined;

  const input = (
    name:
      | "url"
      | "wifiName"
      | "wifiPassword"
      | "name"
      | "company"
      | "job"
      | "contactEmail"
      | "contactUrl"
      | "email"
      | "subject",
    label: ReactNode,
    longest: number,
    more: React.ComponentProps<"input"> & { hint?: ReactNode } = {},
  ) => {
    const { hint, ...props } = more;
    return (
      <Field name={name} label={label} hint={hint} error={fault(name, draft[name])}>
        <Input
          className="min-h-12"
          autoComplete="off"
          maxLength={longest}
          value={draft[name]}
          onChange={(event) => change({ [name]: event.target.value })}
          onBlur={leave(name)}
          {...props}
        />
      </Field>
    );
  };
  const address = {
    type: "text",
    inputMode: "url",
    autoCapitalize: "none",
    spellCheck: false,
  } as const;
  const mail = {
    type: "text",
    inputMode: "email",
    autoCapitalize: "none",
    spellCheck: false,
  } as const;

  const phone = (label: string, use: string) => {
    const number = readPhone(draft.number, draft.country);
    return (
      <PhoneField
        label={label}
        country={draft.country}
        number={draft.number}
        onCountry={(country) => change({ country })}
        onNumber={(value) => change({ number: value })}
        onBlur={leave("number")}
        error={fault("number", draft.number)}
        hint={
          number ? (
            <>
              {use} <b className="text-ink">{showPhone(number)}</b>.
            </>
          ) : undefined
        }
      />
    );
  };

  switch (draft.kind) {
    case "website":
      return input("url", "Website address", limits.url, {
        ...address,
        placeholder: "mybusiness.com",
        hint: "Also a Facebook page, a menu or a form. Copy its address and paste it here.",
      });
    case "whatsapp":
      return (
        <>
          {phone("WhatsApp number", "The code will use")}
          <Field
            name="message"
            label={<>First message{optional}</>}
            hint="The customer can change it before sending."
          >
            <Input
              className="min-h-12"
              maxLength={limits.message}
              value={draft.message}
              onChange={(event) => change({ message: event.target.value })}
            />
          </Field>
        </>
      );
    case "call":
      return phone("Phone number", "The code will call");
    case "text":
      return (
        <Field
          name="text"
          label="Your text"
          hint={`${draft.text.length} of ${limits.text} letters. Short text scans best.`}
        >
          <Textarea
            rows={4}
            maxLength={limits.text}
            value={draft.text}
            onChange={(event) => change({ text: event.target.value })}
          />
        </Field>
      );
    case "wifi":
      return (
        <>
          {input("wifiName", "Name of the Wi-Fi", limits.wifiName, {
            autoCapitalize: "none",
            spellCheck: false,
            hint: "Exactly as phones show it, with the same capital letters.",
          })}
          <Choice
            label="Does it have a password?"
            options={[
              { value: "yes", name: "Password" },
              { value: "no", name: "No password" },
            ]}
            value={draft.wifiOpen ? "no" : "yes"}
            onChange={(answer) => change({ wifiOpen: answer === "no" })}
          />
          {draft.wifiOpen
            ? null
            : input("wifiPassword", "Password", limits.wifiPassword, {
                autoCapitalize: "none",
                spellCheck: false,
                hint: "Everybody who scans the code can join and can also see the password.",
              })}
          {draft.wifiOpen ? null : (
            <label className="-my-2 flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-primary"
                checked={draft.wifiKeep}
                onChange={(event) => change({ wifiKeep: event.target.checked })}
              />
              Keep the password on this {device}
            </label>
          )}
        </>
      );
    case "contact":
      return (
        <>
          {input("name", "Name", limits.short)}
          {phone("Phone number", "The card will hold")}
          {input("contactEmail", <>Email{optional}</>, limits.email, mail)}
          {input("company", <>Business{optional}</>, limits.short)}
          {input("job", <>Job{optional}</>, limits.short)}
          {input("contactUrl", <>Website{optional}</>, limits.url, address)}
        </>
      );
    case "email":
      return (
        <>
          {input("email", "Email address", limits.email, mail)}
          {input("subject", <>Subject{optional}</>, limits.subject)}
          <Field name="body" label={<>First message{optional}</>}>
            <Textarea
              rows={3}
              maxLength={limits.message}
              value={draft.body}
              onChange={(event) => change({ body: event.target.value })}
            />
          </Field>
        </>
      );
  }
}
