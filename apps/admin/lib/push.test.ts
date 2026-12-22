import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAccessToken, sendPush, serviceAccountFrom, signedAssertion } from "./push";
import {
  dailyMessage,
  fcmBody,
  newLeadMessage,
  paymentMessage,
  systemsMessage,
  testMessage,
} from "./push-messages";
import type { AdminDb } from "./supabase";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const account = {
  project_id: "corex-admin",
  client_email: "push@corex-admin.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
};
const env = { FCM_SERVICE_ACCOUNT: JSON.stringify(account) };

type Call = { url: string; body: string; auth: string | null };

/** A database with these phones, recording deleted tokens and "once" keys. */
function database(tokens: string[], options: { fail?: boolean } = {}) {
  const forgotten: unknown[] = [];
  const used = new Set<string>();
  const rpc = vi.fn((name: string, args: Record<string, unknown>) => {
    if (options.fail) return Promise.resolve({ data: null, error: { message: "down" } });
    if (name === "hit_rate_limit") {
      const first = !used.has(String(args.p_key));
      used.add(String(args.p_key));
      return Promise.resolve({ data: first, error: null });
    }
    const data = tokens.map((t, i) => ({ device_id: `d${i}`, push_token: t }));
    return Promise.resolve({ data, error: null });
  });
  const update = {
    eq: (column: string, value: string) => {
      forgotten.push([column, value]);
      return update;
    },
    then: (resolve: (v: unknown) => void) => {
      resolve({ error: null });
    },
  };
  const service = { rpc, from: () => ({ update: () => update }) } as unknown as AdminDb;
  return { service, rpc, forgotten };
}

function google(answer: (token: string) => Response = () => Response.json({ name: "ok" })) {
  const calls: Call[] = [];
  const fetcher = vi.fn((url: string, init: RequestInit) => {
    const body = String(init.body);
    calls.push({ url, body, auth: new Headers(init.headers).get("authorization") });
    if (url.includes("oauth2")) {
      return Promise.resolve(Response.json({ access_token: "ya29.token", expires_in: 3600 }));
    }
    const { message } = JSON.parse(body) as { message: { token: string } };
    return Promise.resolve(answer(message.token));
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

beforeEach(() => forgetAccessToken());

describe("what notifications say (decision A4)", () => {
  const id = "7d3f0a5e-7a1c-4f0e-9f55-0a4f6f1f2b11";

  it("says what happened and opens the right page", () => {
    expect(newLeadMessage(id)).toMatchObject({ title: "New website lead", path: `/leads/${id}` });
    expect(paymentMessage(id, "p", "Musu Kamara")).toMatchObject({
      body: "Musu Kamara recorded a payment. Tap to see it.",
      path: `/invoices/${id}`,
    });
    expect(systemsMessage(1, 0).title).toBe("A system is down");
    expect(systemsMessage(2, 1).title).toBe("2 systems are down");
    expect(systemsMessage(0, 1).title).toBe("A system is back up");
    expect(dailyMessage(1).body).toBe("1 item needs your attention.");
    expect(dailyMessage(4)).toMatchObject({
      body: "4 items need your attention.",
      path: "/#attention-h",
    });
  });

  it("is private on a locked phone, in its own channel, with nothing extra in the data", () => {
    for (const message of [
      newLeadMessage(id),
      systemsMessage(1, 0),
      dailyMessage(2),
      testMessage(),
    ]) {
      const { message: sent } = fcmBody(message, "token");
      expect(sent.android.notification.visibility).toBe("PRIVATE");
      expect(sent.data).toEqual({ path: message.path });
    }
    expect(fcmBody(systemsMessage(1, 0), "t").message.android).toMatchObject({
      priority: "HIGH",
      ttl: "3600s",
      notification: { channel_id: "systems", tag: "systems" },
    });
    expect(fcmBody(testMessage(), "t").message.android.notification.channel_id).toBe("general");
  });
});

describe("the Firebase key", () => {
  it("is accepted only as a complete service account", () => {
    expect(serviceAccountFrom(env.FCM_SERVICE_ACCOUNT)?.project_id).toBe("corex-admin");
    for (const bad of [
      undefined,
      "",
      "not json",
      JSON.stringify({ ...account, private_key: "-----BEGIN PRIVATE KEY-----\nx" }),
      JSON.stringify({ ...account, project_id: "../other" }),
    ]) {
      expect(serviceAccountFrom(bad)).toBeNull();
    }
  });

  it("signs a one-hour request that Google can verify", () => {
    const jwt = signedAssertion(account, "https://oauth2.googleapis.com/token", 1_800_000_000_000);
    const [head, body, signature] = jwt.split(".") as [string, string, string];
    const valid = verify(
      "RSA-SHA256",
      Buffer.from(`${head}.${body}`),
      createPublicKey(publicKey.export({ type: "spki", format: "pem" })),
      Buffer.from(signature, "base64url"),
    );
    expect(valid).toBe(true);
    expect(JSON.parse(Buffer.from(body, "base64url").toString())).toEqual({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
  });
});

describe("sending", () => {
  it("sends to each phone with one access token", async () => {
    const { service } = database(["one", "two"]);
    const { fetcher, calls } = google();
    expect(await sendPush(service, dailyMessage(3), { env, fetcher })).toEqual({
      status: "sent",
      sent: 2,
      failed: 0,
      gone: 0,
    });
    await sendPush(service, dailyMessage(3), { env, fetcher });
    expect(calls.filter((c) => c.url.includes("oauth2"))).toHaveLength(1);
    const sends = calls.filter((c) => c.url.includes("fcm"));
    expect(sends).toHaveLength(4);
    expect(sends[0]).toMatchObject({
      url: "https://fcm.googleapis.com/v1/projects/corex-admin/messages:send",
      auth: "Bearer ya29.token",
    });
  });

  it("forgets only tokens Firebase says are gone", async () => {
    const { service, forgotten } = database(["alive", "gone", "busy", "wrong"]);
    const { fetcher } = google((token) => {
      if (token === "gone") {
        return Response.json(
          { error: { details: [{ errorCode: "UNREGISTERED" }] } },
          { status: 404 },
        );
      }
      if (token === "busy") return Response.json({}, { status: 503 });
      if (token === "wrong") return Response.json({ error: {} }, { status: 404 });
      return Response.json({ name: "ok" });
    });
    expect(await sendPush(service, dailyMessage(1), { env, fetcher })).toEqual({
      status: "sent",
      sent: 1,
      failed: 2,
      gone: 1,
    });
    expect(forgotten).toEqual([
      ["id", "d1"],
      ["push_token", "gone"],
    ]);
  });

  it("sends once per key, and passes on who to leave out", async () => {
    const { service, rpc } = database(["one"]);
    const { fetcher, calls } = google();
    const options = { env, fetcher, once: "payment:1", except: "admin-1" };
    expect((await sendPush(service, dailyMessage(1), options)).status).toBe("sent");
    expect((await sendPush(service, dailyMessage(1), options)).status).toBe("repeat");
    expect(calls.filter((c) => c.url.includes("fcm"))).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith(
      "notification_targets",
      expect.objectContaining({ p_except: "admin-1" }),
    );
  });

  it("never throws: no key, no database, Google unreachable or refusing", async () => {
    const { fetcher, calls } = google();
    expect(
      (await sendPush(database(["a"]).service, dailyMessage(1), { env: {}, fetcher })).status,
    ).toBe("off");
    expect(calls).toHaveLength(0);
    const broken = database(["a"], { fail: true }).service;
    expect((await sendPush(broken, dailyMessage(1), { env, fetcher })).status).toBe("failed");
    const offline = vi.fn(() => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    expect(
      (await sendPush(database(["a"]).service, dailyMessage(1), { env, fetcher: offline })).status,
    ).toBe("failed");
    const refused = vi.fn(() =>
      Promise.resolve(new Response("", { status: 400 })),
    ) as unknown as typeof fetch;
    expect(
      (await sendPush(database(["a"]).service, dailyMessage(1), { env, fetcher: refused })).status,
    ).toBe("failed");
  });

  it("uses a stand-in for Firebase only on this machine", async () => {
    const { fetcher, calls } = google();
    await sendPush(database(["a"]).service, dailyMessage(1), {
      env: { ...env, FCM_TEST_SERVER: "https://evil.example" },
      fetcher,
    });
    expect(calls.every((c) => new URL(c.url).hostname.endsWith("googleapis.com"))).toBe(true);
  });
});
