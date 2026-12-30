import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { SecondCode } from "../components/CodeStep";
import { ErrorNotice, Notice } from "../components/feedback";
import { Button, PasswordField, TextField } from "../components/form";
import { Page } from "../components/Shell";
import { useT } from "../i18n";
import { useAfterAuth } from "../lib/after-auth";
import { ALIAS } from "../lib/alias";
import { api, ApiError } from "../lib/api";
import { deviceKind } from "../lib/auth";
import { useFormat } from "../lib/format";
import { useAction, useTitle } from "../lib/hooks";
import type { TokenPair } from "../lib/types";

export default function Login() {
  const t = useT();
  const a = t.auth;
  const f = useFormat();
  useTitle(a.login);
  const { intent, finish } = useAfterAuth();
  const { busy, error, run } = useAction();
  const [alias, setAlias] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState<string | null>(null); // asked for only when the account needs it

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      // Anything the server would refuse as malformed cannot be a real login either: give the same plain answer.
      if (!ALIAS.test(alias.trim()) || password.length < 10) throw new ApiError(401, "invalid alias or password");
      try {
        const json = { alias: alias.trim(), password, device: deviceKind(), ...(code ? { code } : {}) };
        await finish(await api<TokenPair>("/auth/login", { method: "POST", auth: false, json }));
      } catch (err) {
        if (err instanceof ApiError && err.detail === "code required" && code === null) return setCode("");
        throw err;
      }
    });
  };
  return (
    <Page narrow>
      <div className="page-head">
        <h1>{a.loginTitle}</h1>
      </div>
      <form className="stack form" onSubmit={submit}>
        {intent?.slotId && <Notice>{intent.at && intent.who ? a.holding(intent.who, f.whenIn(intent.at)) : a.continueBooking}</Notice>}
        <TextField
          label={a.alias}
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          dir="auto"
          required
        />
        <PasswordField
          label={a.password}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        {code !== null && <SecondCode value={code} onChange={setCode} />}
        <ErrorNotice error={error} />
        <Button type="submit" variant="primary" busy={busy} busyLabel={a.loggingIn}>
          {a.login}
        </Button>
        <p>
          <Link to="/recover" state={intent}>
            {a.forgot}
          </Link>
        </p>
        <p>
          {a.noAccount}{" "}
          <Link to="/signup" state={intent}>
            {a.create}
          </Link>
        </p>
      </form>
    </Page>
  );
}
