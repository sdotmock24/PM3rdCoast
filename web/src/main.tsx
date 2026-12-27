import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { authEnabled, completeSignIn, isSignedIn, signIn } from "./auth";
import "./styles.css";

type State = "loading" | "signedOut" | "signedIn";

function Root() {
  const [state, setState] = useState<State>(authEnabled ? "loading" : "signedIn");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authEnabled) return;
    completeSignIn()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setState(isSignedIn() ? "signedIn" : "signedOut"));
  }, []);

  if (state === "loading") return <div className="splash">Loading…</div>;
  if (state === "signedOut") {
    return (
      <div className="splash">
        <h1>PM3rdCoast</h1>
        <p>A small-team project tracker.</p>
        {error && <p className="error">{error}</p>}
        <button onClick={() => void signIn()}>Sign in</button>
      </div>
    );
  }
  return <App onSignedOut={() => setState("signedOut")} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
