// Cognito sign-in with the authorization code flow + PKCE. No SDK needed.
// Config is baked in at build time by the deploy workflow from Terraform outputs.

const DOMAIN = import.meta.env.VITE_COGNITO_DOMAIN as string | undefined; // e.g. https://pm3rdcoast-123.auth.us-west-2.amazoncognito.com
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined;
const SCOPES = "openid email profile";
const KEY = "pm3rdcoast:auth";
const VERIFIER_KEY = "pm3rdcoast:pkce";

export const authEnabled = Boolean(DOMAIN && CLIENT_ID);

interface Tokens {
  idToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
}

const redirectUri = () => `${window.location.origin}/`;

function b64url(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  arr.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function load(): Tokens | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

function save(t: Tokens | null) {
  try {
    if (t) sessionStorage.setItem(KEY, JSON.stringify(t));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage blocked: tokens live only for this page load */
  }
  memory = t;
}

let memory: Tokens | null = null;

async function tokenRequest(body: Record<string, string>): Promise<Tokens> {
  const res = await fetch(`${DOMAIN}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID!, ...body }),
  });
  if (!res.ok) throw new Error(`sign-in failed (${res.status})`);
  const j = (await res.json()) as { id_token: string; refresh_token?: string; expires_in: number };
  return {
    idToken: j.id_token,
    refreshToken: j.refresh_token ?? body.refresh_token,
    expiresAt: Date.now() + j.expires_in * 1000,
  };
}

export async function signIn() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  sessionStorage.setItem(VERIFIER_KEY, JSON.stringify({ verifier, state }));
  const q = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID!,
    redirect_uri: redirectUri(),
    scope: SCOPES,
    code_challenge_method: "S256",
    code_challenge: challenge,
    state,
  });
  window.location.assign(`${DOMAIN}/oauth2/authorize?${q}`);
}

export function signOut() {
  save(null);
  const q = new URLSearchParams({ client_id: CLIENT_ID!, logout_uri: redirectUri() });
  window.location.assign(`${DOMAIN}/logout?${q}`);
}

/** Call once on load: finishes a sign-in redirect if the URL carries ?code=. */
export async function completeSignIn(): Promise<void> {
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  if (!code) return;
  const saved = JSON.parse(sessionStorage.getItem(VERIFIER_KEY) ?? "null") as { verifier: string; state: string } | null;
  sessionStorage.removeItem(VERIFIER_KEY);
  window.history.replaceState(null, "", url.pathname); // drop code/state from the address bar
  if (!saved || saved.state !== url.searchParams.get("state")) throw new Error("sign-in state mismatch, try again");
  save(
    await tokenRequest({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
      code_verifier: saved.verifier,
    }),
  );
}

export function isSignedIn() {
  return Boolean(memory ?? load());
}

/** A valid ID token, refreshed if it's within a minute of expiring. Null if signed out. */
export async function getIdToken(): Promise<string | null> {
  let t = memory ?? load();
  if (!t) return null;
  if (Date.now() > t.expiresAt - 60_000) {
    if (!t.refreshToken) {
      save(null);
      return null;
    }
    try {
      t = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refreshToken });
      save(t);
    } catch {
      save(null);
      return null;
    }
  }
  return t.idToken;
}
