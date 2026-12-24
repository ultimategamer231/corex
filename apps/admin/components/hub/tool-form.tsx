"use client";

import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { saveTool } from "@/app/(app)/hub/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { HUB_DEMO_LABELS, HUB_JOB_LABELS, HUB_TYPE_LABELS } from "@/lib/hub";

export type ToolFormValues = {
  id: string;
  title: string;
  type: string;
  slug: string;
  line: string;
  description: string;
  inside: string;
  words: string;
  job: string;
  demo: string;
  price: string;
  position: number;
  /** The address is fixed after the first publishing. */
  addressFixed: boolean;
  /** "corexlr.com/hub/" */
  addressStart: string;
};

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));

export function ToolForm({ tool }: { tool: ToolFormValues }) {
  return (
    <ActionForm action={saveTool} resetOnSuccess={false} aria-label="Texts and price">
      <input type="hidden" name="toolId" value={tool.id} />
      <FormField name="title" label="Title" required>
        <Input defaultValue={tool.title} maxLength={80} />
      </FormField>
      <FormField name="line" label="One line" hint="Shown in lists. At most 120 characters.">
        <Input defaultValue={tool.line} maxLength={120} />
      </FormField>
      <FormField
        name="description"
        label="Description"
        hint="What it does and who it is for. Two or three short sentences."
      >
        <Textarea rows={4} defaultValue={tool.description} maxLength={1000} />
      </FormField>
      <FormField name="inside" label="What is inside" hint="One thing on each line, at most 10.">
        <Textarea rows={5} defaultValue={tool.inside} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="price" label="Price (USD)" hint="0 is free." required>
          <Input inputMode="decimal" defaultValue={tool.price} />
        </FormField>
        <FormField name="type" label="Type" required>
          <Select defaultValue={tool.type}>{options(HUB_TYPE_LABELS)}</Select>
        </FormField>
        <FormField name="job" label="Helps with">
          <Select defaultValue={tool.job}>
            <option value="">None of these</option>
            {options(HUB_JOB_LABELS)}
          </Select>
        </FormField>
        <FormField name="demo" label="Demo to try after it">
          <Select defaultValue={tool.demo}>
            <option value="">No demo</option>
            {options(HUB_DEMO_LABELS)}
          </Select>
        </FormField>
      </div>
      <FormField
        name="words"
        label="Other words people search for"
        hint="With spaces between them, for example: savings group excel."
      >
        <Input defaultValue={tool.words} maxLength={200} />
      </FormField>
      <FormField
        name="position"
        label="Place in the list"
        hint="Lower numbers come first."
        className="sm:max-w-48"
      >
        <Input type="number" min={1} max={999} defaultValue={tool.position} />
      </FormField>
      {tool.addressFixed ? (
        <div className="flex flex-col gap-1">
          <p className="font-semibold text-ink">Address</p>
          <p className="break-words text-ink">
            {tool.addressStart}
            {tool.slug}
          </p>
          <p className="text-sm text-muted">Fixed since it was first published.</p>
        </div>
      ) : (
        <FormField
          name="slug"
          label="Address"
          hint={`After ${tool.addressStart}. It cannot change after the first publishing.`}
          required
        >
          <Input defaultValue={tool.slug} maxLength={60} autoCapitalize="none" spellCheck={false} />
        </FormField>
      )}
      <div>
        <SubmitButton variant="primary">Save</SubmitButton>
      </div>
    </ActionForm>
  );
}
