import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useT } from "../i18n";
import { api, tokens } from "../lib/api";
import { logIn, useAuth } from "../lib/auth";
import type { Role, TokenPair } from "../lib/types";
import { resetDemo } from "./server";

export default function DemoBar() {
  const t = useT();
  const d = t.demo;
  const nav = useNavigate();
  const role = useAuth((s) => s.role);
  useEffect(() => {
    document.body.classList.add("has-demo");
    return () => document.body.classList.remove("has-demo");
  }, []);
  const as = async (id: string, home: string) => {
    logIn(await api<TokenPair>("/demo/as", { method: "POST", json: { id }, auth: false }));
    nav(home);
  };
  const views: [Role | null, string, () => void][] = [
    [
      null,
      d.visitor,
      () => {
        nav("/");
        tokens.clear();
      },
    ],
    ["PATIENT", d.patient, () => void as("u-client", "/bookings")],
    ["THERAPIST", d.therapist, () => void as("u-layla", "/practice")],
    ["ADMIN", d.admin, () => void as("u-admin", "/admin")],
  ];
  return (
    <aside className="demo-bar" aria-label={d.label}>
      <div className="wrap demo-in">
        <p>
          <strong>{d.label}</strong> <span className="soft demo-note">{d.note}</span>
        </p>
        <div
          className="row demo-end"
          role="group"
          aria-label={d.viewAs}
          style={{ flexWrap: "nowrap", "--gap": "0.375rem" } as React.CSSProperties}
        >
          <span className="soft">{d.viewAs}</span>
          {views.map(([r, label, go]) => (
            <button key={label} type="button" aria-pressed={role === r} onClick={go}>
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              tokens.clear();
              resetDemo();
              nav("/");
              location.reload();
            }}
          >
            {d.reset}
          </button>
        </div>
      </div>
    </aside>
  );
}
