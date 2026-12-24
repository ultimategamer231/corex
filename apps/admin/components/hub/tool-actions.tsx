import { deleteTool, hideTool, publishTool } from "@/app/(app)/hub/actions";
import { ConfirmAction } from "@/components/confirm-action";
import type { HubStatus } from "@/lib/hub";

type Tool = { id: string; title: string; status: HubStatus };

/** Publish or Hide, whichever the tool can do now. */
export function PublishOrHide({
  tool,
  main = false,
}: {
  tool: Tool;
  /** The one important button of the page, in the accent color. */
  main?: boolean;
}) {
  const size = main ? ("md" as const) : ("sm" as const);
  if (tool.status === "published")
    return (
      <ConfirmAction
        action={hideTool}
        fields={{ toolId: tool.id }}
        triggerLabel="Hide"
        triggerName={`Hide ${tool.title}`}
        triggerSize={size}
        title={`Hide ${tool.title}?`}
        description="It leaves the website within 5 minutes. Links that buyers already have keep working. You can publish it again at any time."
        confirmLabel="Hide it"
        variant="primary"
      />
    );
  return (
    <ConfirmAction
      action={publishTool}
      fields={{ toolId: tool.id }}
      triggerLabel="Publish"
      triggerName={`Publish ${tool.title}`}
      triggerSize={size}
      triggerVariant={main ? "accent" : "secondary"}
      title={`Publish ${tool.title}?`}
      description="Everyone can see it on the website within 5 minutes. After the first publishing its address can no longer change."
      confirmLabel="Publish it"
      variant="primary"
    />
  );
}

export function DeleteTool({ tool }: { tool: Tool }) {
  return (
    <ConfirmAction
      action={deleteTool}
      fields={{ toolId: tool.id }}
      triggerLabel="Delete"
      triggerName={`Delete ${tool.title}`}
      title={`Delete ${tool.title}?`}
      description="The tool, every version of its file and its pictures are deleted for good. Nobody can bring them back, and its address is never used again. Download the file first if you do not have a copy."
      confirmLabel="Delete it for good"
    />
  );
}
