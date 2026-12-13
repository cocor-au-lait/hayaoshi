import { useEffect, useState } from "react";
import { auth } from "void/client";
import { Button } from "@/components/ui/button";

type Status = "loading" | "signed-out" | "allowed" | "denied" | "error";

export function HostAuth({ onAllowedChange }: { onAllowedChange: (allowed: boolean) => void }) {
  const [status, setStatus] = useState<Status>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function checkSession() {
      setStatus("loading");
      try {
        const response = await fetch("/api/host/session", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) {
          setStatus("signed-out");
        } else if (response.status === 403) {
          setStatus("denied");
        } else if (response.ok) {
          const body: unknown = await response.json();
          if (
            typeof body !== "object" ||
            body === null ||
            !("allowed" in body) ||
            typeof body.allowed !== "boolean"
          ) {
            throw new Error("Invalid session response");
          }
          setStatus(body.allowed ? "allowed" : "denied");
        } else {
          throw new Error("Session request failed");
        }
      } catch {
        if (!controller.signal.aborted) {
          setStatus("error");
        }
      }
    }
    void checkSession();
    return () => {
      controller.abort();
    };
  }, [attempt]);

  useEffect(() => {
    onAllowedChange(status === "allowed");
  }, [status, onAllowedChange]);

  async function signIn() {
    setBusy(true);
    setError("");
    try {
      const result = await auth.signIn.social({
        provider: "github",
        callbackURL: window.location.href,
      });
      if (result.error) {
        throw new Error(result.error.message);
      }
    } catch {
      setError("GitHub へのログインに失敗しました。もう一度お試しください。");
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      const result = await auth.signOut();
      if (result.error) {
        throw new Error(result.error.message);
      }
      setStatus("signed-out");
    } catch {
      setError("ログアウトに失敗しました。もう一度お試しください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg bg-muted p-4 text-sm" aria-live="polite">
      {status === "loading" && <p>ホストの認証状態を確認しています...</p>}
      {status === "signed-out" && <p>ホストとして利用するには GitHub でログインしてください。</p>}
      {status === "allowed" && <p>ホストとして認証されました。</p>}
      {status === "denied" && <p>このアカウントにはホストの権限がありません。</p>}
      {status === "error" && <p role="alert">認証状態を確認できませんでした。</p>}
      {error && <p role="alert">{error}</p>}
      {status === "signed-out" && (
        <Button type="button" variant="outline" disabled={busy} onClick={() => void signIn()}>
          {busy ? "ログイン中..." : "GitHub でログイン"}
        </Button>
      )}
      {(status === "allowed" || status === "denied") && (
        <Button type="button" variant="outline" disabled={busy} onClick={() => void signOut()}>
          {busy ? "ログアウト中..." : "ログアウト"}
        </Button>
      )}
      {status === "error" && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setAttempt((value) => value + 1);
          }}
        >
          再試行
        </Button>
      )}
    </div>
  );
}
