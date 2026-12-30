// How the copy on a device opens without internet (FIN-86): the key of the copy is locked once
// more, with a finger or face where the phone allows it, or with a password or a PIN.
import { type Bytes, type Sealed, sealBytes, unsealBytes } from "./store";

export type Word = "password" | "pin";
export type Way = "finger" | Word;
export type Wrap = { way: Way; salt: Bytes; sealed: Sealed; credential?: Bytes; rounds?: number };

/** After so many wrong tries the copy is removed. */
export const TRIES = 10;
export const PASSWORD_LENGTH = 12;
/** OWASP's number for PBKDF2 with SHA-256. */
const ROUNDS = 600_000;

/** Whether this can be the password or PIN; the server never sees it. */
export function goodWord(way: Word, word: string): boolean {
  if (way === "password") return word.length >= PASSWORD_LENGTH;
  // 111111 and 123456 are the first ones somebody tries.
  return (
    /^\d{6}$/.test(word) &&
    !/^(\d)\1+$/.test(word) &&
    !"01234567890".includes(word) &&
    !"09876543210".includes(word)
  );
}

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const LABEL = "corex-books-key";

async function keyFromWord(word: string, salt: Bytes, rounds: number): Promise<CryptoKey> {
  const text = new TextEncoder().encode(word.normalize("NFKC"));
  const base = await crypto.subtle.importKey("raw", text, "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function lockWithWord(raw: Bytes, way: Word, word: string, rounds = ROUNDS) {
  const salt = random(16);
  const key = await keyFromWord(word, salt, rounds);
  return { way, salt, rounds, sealed: await sealBytes(key, LABEL, raw) } satisfies Wrap;
}
/** The key of the copy, or null when the word is wrong. */
export async function openWithWord(wrap: Wrap, word: string): Promise<Bytes | null> {
  const key = await keyFromWord(word, wrap.salt, wrap.rounds ?? ROUNDS);
  return unsealBytes(key, LABEL, wrap.sealed).catch(() => null);
}

// Finger or face -------------------------------------------------------------------------------------

type PrfOutput = { prf?: { enabled?: boolean; results?: { first?: BufferSource } } };
const secretOf = (credential: Credential | null): Bytes | null => {
  const output = (credential as PublicKeyCredential | null)?.getClientExtensionResults() as
    PrfOutput | undefined;
  const first = output?.prf?.results?.first;
  if (!first) return null;
  return first instanceof ArrayBuffer
    ? new Uint8Array(first)
    : new Uint8Array(first.buffer as ArrayBuffer, first.byteOffset, first.byteLength);
};
/** What only this finger on this device gives: the same for the same salt, every time. */
async function ask(credential: Bytes, salt: Bytes): Promise<Bytes | null> {
  return secretOf(
    await navigator.credentials.get({
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: "public-key", id: credential, transports: ["internal"] }],
        userVerification: "required",
        timeout: 60_000,
        extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
      },
    }),
  );
}
async function keyFromSecret(secret: Bytes, salt: Bytes): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: new TextEncoder().encode(LABEL) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Whether this phone or computer has a finger, a face or its own PIN to ask for. */
export const hasFinger = async (): Promise<boolean> =>
  typeof PublicKeyCredential !== "undefined" &&
  PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false);

/** Null when this browser cannot make a key from it: then a password or PIN is asked. */
export async function lockWithFinger(raw: Bytes, name: string, app: string): Promise<Wrap | null> {
  const salt = random(32);
  const made = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: app },
      user: { id: random(16), name, displayName: name },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        // "preferred": some phones give the secret only to one that is kept on the phone.
        residentKey: "preferred",
      },
      timeout: 60_000,
      extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!made) return null;
  const { prf } = made.getClientExtensionResults() as PrfOutput;
  if (!prf?.enabled && !prf?.results) return null;
  const credential = new Uint8Array(made.rawId);
  const secret = secretOf(made) ?? (await ask(credential, salt));
  if (!secret) return null;
  const sealed = await sealBytes(await keyFromSecret(secret, salt), LABEL, raw);
  return { way: "finger", salt, credential, sealed };
}
export async function openWithFinger({ credential, salt, sealed }: Wrap): Promise<Bytes | null> {
  const secret = credential ? await ask(credential, salt) : null;
  if (!secret) return null;
  return unsealBytes(await keyFromSecret(secret, salt), LABEL, sealed).catch(() => null);
}
