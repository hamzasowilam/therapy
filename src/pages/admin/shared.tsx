import { useState, type ReactNode } from "react";
import { Dialog, ErrorNotice, Notice, toast } from "../../components/feedback";
import { SecondCode } from "../../components/CodeStep";
import { Button, focusInvalid, PasswordField, RadioGroup, Select, TextArea } from "../../components/form";
import { useT } from "../../i18n";
import { api, ApiError, DEMO } from "../../lib/api";
import { onLogOut } from "../../lib/auth";
import { useFormat } from "../../lib/format";
import { useAction } from "../../lib/hooks";
import type { Decision, Preset, SentMessage } from "../../lib/types";
import { Written } from "../../components/Written";
import { PRESET_TEXT } from "./presets";

/** Some decisions want a password typed in the last minutes, and the server says so when it is time. This runs the
 *  decision, shows the fields once they are asked for, and sends them ahead of it on the next try. */
export function useConfirmed() {
  const t = useT();
  const [password, setPassword] = useState<string | null>(null); // null until the server asks
  const [code, setCode] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const confirmed = async (decide: () => Promise<void>) => {
    setEmpty(password === "");
    if (password === "") return;
    try {
      if (password !== null) await api("/account/confirm", { method: "POST", json: { password, ...(code ? { code } : {}) } });
      await decide();
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.detail === "confirm password" && password === null) return setPassword("");
      if (e.detail === "code required" && code === null) return setCode("");
      throw e;
    }
  };
  const fields = (
    <>
      {password !== null && (
        <PasswordField
          label={t.common.confirmPassword}
          hint={DEMO ? t.demo.password : t.errors.byCode["confirm password"]}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={empty && !password ? t.errors.required : null}
          autoComplete="current-password"
          autoFocus
          required
        />
      )}
      {code !== null && <SecondCode value={code} onChange={setCode} />}
    </>
  );
  return { confirmed, fields };
}

/** What was written and not sent, by the title of the dialog, so that Escape or a click beside it loses nothing. */
const drafts = new Map<string, string>();
onLogOut(() => drafts.clear());

type ReasonProps = {
  title: string;
  yes: string;
  label?: string;
  hint?: string;
  /** What to say when nothing was written, and how long it may be. */
  missing?: string;
  max?: number;
  danger?: boolean;
  /** Common reasons to start from. */
  presets?: Preset[];
  /** Something that also has to be chosen. What was chosen is passed on with the reason. */
  choice?: { legend: string; missing: string; options: { value: string; label: string }[] };
  /** Anything else on the form that has to be filled in first. */
  ready?: boolean;
  onClose: () => void;
  onSend: (reason: string, chosen: string) => Promise<void>;
  children?: ReactNode | ((tried: boolean) => ReactNode);
};

/** Every decision needs a reason in writing. The title names who it is about, so the wrong one is hard to close. For those that
 *  can't be undone the server also wants a password typed in the last minutes, and then this asks for it. */
export function ReasonDialog(props: ReasonProps) {
  const { title, yes, label, hint, missing, max = 500, danger, presets, choice, ready = true, onClose, onSend, children } = props;
  const t = useT();
  const a = t.admin;
  const { busy, error, run } = useAction();
  const [tried, setTried] = useState(false);
  const [reason, write] = useState(drafts.get(title) ?? "");
  const setReason = (text: string) => {
    drafts.set(title, text);
    write(text);
  };
  const [chosen, setChosen] = useState("");
  const { confirmed, fields } = useConfirmed();
  const short = reason.trim().length < 3;
  const send = (form: HTMLFormElement) => {
    setTried(true);
    if (short || !ready || (choice && !chosen)) return focusInvalid(form);
    void run(() =>
      confirmed(async () => {
        await onSend(reason.trim(), chosen);
        drafts.delete(title);
      }),
    );
  };
  return (
    <Dialog
      title={title}
      onClose={onClose}
      onSubmit={send}
      actions={
        <>
          <Button variant={danger ? "danger" : "primary"} type="submit" busy={busy}>
            {yes}
          </Button>
          <Button onClick={onClose}>{t.common.cancel}</Button>
        </>
      }
    >
      {typeof children === "function" ? children(tried) : children}
      {choice && (
        <RadioGroup
          legend={choice.legend}
          layout="stack"
          value={chosen}
          onChange={setChosen}
          options={choice.options}
          error={tried && !chosen ? choice.missing : null}
        />
      )}
      {presets && (
        <Select label={a.preset} value="" onChange={(e) => e.target.value && setReason(PRESET_TEXT[e.target.value as Preset])}>
          <option value="">{a.presetNone}</option>
          {presets.map((x) => (
            <option key={x} value={x}>
              {a.presets[x]}
            </option>
          ))}
        </Select>
      )}
      <TextArea
        label={label ?? a.reason}
        hint={hint ?? a.reasonHint}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={tried && short ? (missing ?? a.reasonBad) : null}
        maxLength={max}
        rows={presets ? 6 : 3}
        dir="auto"
        required
      />
      {fields}
      <ErrorNotice error={error} />
    </Dialog>
  );
}

export const Facts = ({ rows }: { rows: [string, ReactNode][] }) => (
  <dl className="facts">
    {rows.map(([k, v]) => (
      <div key={k}>
        <dt>{k}</dt>
        <dd>{v}</dd>
      </div>
    ))}
  </dl>
);

export function Decided({ by }: { by: Decision }) {
  const a = useT().admin;
  const f = useFormat();
  if (!by.resolved_at) return null;
  return (
    <div>
      <p>
        <strong>{a.decidedBy(by.resolved_by ?? "", f.whenIn(by.resolved_at))}</strong>
      </p>
      <Written text={by.resolution} />
    </div>
  );
}

/** Writes to one side of a session, by alias, inside Sakina: nobody on the team sees or needs a phone number. */
type MessageProps = {
  booking: string;
  to: "client" | "therapist";
  who: string;
  /** This is about a report the therapist must not find out about. */
  secret?: boolean;
  onSent: () => void;
};
export function MessageButton({ booking, to, who, secret, onSent }: MessageProps) {
  const a = useT().admin;
  const [writing, setWriting] = useState(false);
  return (
    <>
      <Button variant="text" onClick={() => setWriting(true)}>
        {to === "client" ? a.writeClient : a.writeTherapist}
      </Button>
      {writing && (
        <ReasonDialog
          title={a.write(who)}
          yes={a.writeLabelSend}
          label={a.writeLabel}
          hint={a.writeHint}
          missing={a.writeBad}
          max={1000}
          onClose={() => setWriting(false)}
          onSend={async (text) => {
            await api("/admin/messages", { method: "POST", json: { booking_id: booking, to, text } });
            toast(a.written);
            setWriting(false);
            onSent();
          }}
        >
          <p>{a.writeBody}</p>
          {secret && to === "therapist" && <Notice tone="warn">{a.writeSecret}</Notice>}
        </ReasonDialog>
      )}
    </>
  );
}

/** What the team wrote about a case, and what came back. */
export function Messages({ list, client, therapist }: { list: SentMessage[]; client: string; therapist: string }) {
  const a = useT().admin;
  const f = useFormat();
  if (!list.length) return null;
  return (
    <section className="stack sent">
      <h4>{a.messages}</h4>
      <ul className="lines">
        {list.map((m) => (
          <li key={m.id}>
            <span>
              <span className="small soft">
                {a.sentTo(m.to === "client" ? client : therapist)}, {f.whenIn(m.sent_at)}
              </span>
              <br />
              <span dir="auto" className="as-written">
                {m.text}
              </span>
              {m.reply ? (
                <>
                  <br />
                  <strong>{a.replied(f.whenIn(m.replied_at!))}</strong>
                  <br />
                  <span dir="auto" className="as-written">
                    {m.reply}
                  </span>
                </>
              ) : (
                <>
                  <br />
                  <span className="small soft">{m.read_at ? a.readAt(f.whenIn(m.read_at)) : a.unread}</span>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function useWaiting() {
  const a = useT().admin;
  return (since: string) => a.waiting(a.hours(Math.floor((Date.now() - Date.parse(since)) / 3_600_000)));
}
