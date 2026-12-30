import { useState } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { useFormat } from "../lib/format";
import { useAction, useLoad } from "../lib/hooks";
import type { TeamMessage } from "../lib/types";
import { ErrorNotice, Notice, toast } from "./feedback";
import { Button, focusInvalid, TextArea } from "./form";

function Message({ m, onGone }: { m: TeamMessage; onGone: () => void }) {
  const t = useT();
  const s = t.sessions;
  const f = useFormat();
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useAction();
  const about = `m-${m.id}`;
  const read = async () => {
    onGone();
    await api(`/account/messages/${m.id}/read`, { method: "POST" }).catch(() => undefined); // it will be here again next time
  };
  const reply = (form: HTMLFormElement) => {
    setTried(true);
    if (!text.trim()) return focusInvalid(form);
    void run(async () => {
      await api(`/account/messages/${m.id}/reply`, { method: "POST", json: { text: text.trim() } });
      toast(s.replySent);
      onGone();
    });
  };
  return (
    <Notice>
      <p className="small soft" id={about}>
        {f.when(m.sent_at)}
      </p>
      <p dir="auto" className="as-written">
        {m.text}
      </p>
      {writing ? (
        <form
          className="stack"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            reply(e.currentTarget);
          }}
        >
          <TextArea
            label={s.replyLabel}
            hint={s.replyHint}
            error={tried && !text.trim() ? t.errors.required : null}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            rows={4}
            dir="auto"
            autoFocus
          />
          <ErrorNotice error={error} />
          <div className="row">
            <Button type="submit" variant="primary" small busy={busy}>
              {s.replySend}
            </Button>
            <Button small onClick={() => setWriting(false)}>
              {t.common.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="row">
          <Button small aria-describedby={about} onClick={() => setWriting(true)}>
            {s.reply}
          </Button>
          <Button small variant="text" aria-describedby={about} onClick={() => void read()}>
            {s.messageRead}
          </Button>
        </div>
      )}
    </Notice>
  );
}

/** The team's only way to reach someone who never told us how, with room for one answer to each message. If it can't be
 *  loaded, the page around it still works. */
export function TeamMessages() {
  const s = useT().sessions;
  const { data, setData } = useLoad(() => api<TeamMessage[]>("/account/messages"), []);
  if (!data?.length) return null;
  const gone = (id: string) => {
    setData(data.filter((m) => m.id !== id));
    // the buttons went with it: to this list's title, or to the page's when it was the last one
    setTimeout(() => (document.getElementById("team-messages") ?? document.querySelector<HTMLElement>("#main h1"))?.focus());
  };
  return (
    <section className="stack" aria-labelledby="team-messages">
      <h2 id="team-messages" tabIndex={-1} className="no-ring">
        {s.messagesTitle}
      </h2>
      {data.map((m) => (
        <Message key={m.id} m={m} onGone={() => gone(m.id)} />
      ))}
    </section>
  );
}
