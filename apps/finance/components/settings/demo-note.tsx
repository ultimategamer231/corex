import { Alert } from "@corex/ui/components/alert";
import { demoInstance } from "@/lib/demo";
import { words } from "@/words";

/** Said on every settings page of the demo. */
export function DemoNote() {
  return demoInstance() ? (
    <Alert tone="info" className="mb-5">
      {words.setup.demo}
    </Alert>
  ) : null;
}
