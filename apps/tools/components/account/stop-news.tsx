"use client";

import { Button } from "@corex/ui/components/button";
import { useState, useSyncExternalStore } from "react";
import { Message } from "@/components/message";
import { ToolLink } from "@/components/tool-link";
import { type AnswerState, askServer } from "@/lib/account";
import { Trouble } from "./parts";

const subscribe = (change: () => void) => {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
};

/**
 * The stop link of a newsletter (ACC-08). Its code stands behind "#", which no server and no
 * visit counter sees. Opening the page changes nothing, because mail programs open links to
 * check them; the button does.
 */
export function StopNews() {
  const code = useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => null,
  );
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<AnswerState | null>(null);

  if (answer === "stopped")
    return (
      <Message title="You get no more news from Corex">
        <p role="status">
          Your free account stays, and your downloads still have no line. You can say yes again on
          your account page.
        </p>
        <p>
          <ToolLink href="/">Go to Corex Tools</ToolLink>
        </p>
      </Message>
    );
  if (code === "" || answer === "unknown" || answer === "bad")
    return (
      <Message title="This link does not work any more">
        <p>
          The account may be deleted already, and then you get no news. Or a part of the link is
          missing: open it again from the email.
        </p>
        <p>
          <ToolLink href="/account">You can also stop the news on your account page</ToolLink>
        </p>
      </Message>
    );
  return (
    <Message title="Stop the news from Corex?">
      <p>One tap, and we send you no more tips and news. You do not have to sign in.</p>
      {answer ? <Trouble state={answer} /> : null}
      <Button
        size="lg"
        disabled={busy || code === null}
        onClick={() => {
          setBusy(true);
          void askServer("stop", { stop: code }).then(({ state }) => {
            setAnswer(state);
            setBusy(false);
          });
        }}
      >
        {busy ? "One moment…" : "Stop the news"}
      </Button>
    </Message>
  );
}
