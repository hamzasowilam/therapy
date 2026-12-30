import { useMemo, useState, type FormEvent } from "react";
import { useT } from "../i18n";
import { normalize, pickChallenge, wordNumber } from "../lib/seed";
import { Dialog, ErrorNotice, toast } from "./feedback";
import { Button, Check, focusInvalid, TextField } from "./form";

type WordsProps = {
  alias: string;
  words: string[];
  /** For someone with no safe place to keep them today: the account is made all the same. */
  skip?: { busy: boolean; error: string | null; onSkip: () => void };
  onNext: () => void;
  onBack: () => void;
};
/** Twelve words to copy. Each has a fixed number too, and for people reading in Arabic the number comes first. */
export function Words({ alias, words, skip, onNext, onBack }: WordsProps) {
  const t = useT();
  const a = t.auth;
  const [saved, setSaved] = useState(false);
  const [tried, setTried] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText([alias, ...words.map((w, i) => `${i + 1}. ${w} ${wordNumber(w)}`)].join("\n"));
      toast(t.common.copied);
    } catch {
      toast(t.errors.copy, { bad: true });
    }
  };
  return (
    <form
      className="stack form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (saved) onNext();
        else focusInvalid(e.currentTarget);
      }}
    >
      <p>{a.wordsBody}</p>
      <p>{a.wordsNumbers}</p>
      <div>
        <div className="row">
          <Button small onClick={() => void copy()}>
            {a.wordsCopy}
          </Button>
          {skip && (
            <Button small variant="text" onClick={() => setSkipping(true)}>
              {a.wordsSkip}
            </Button>
          )}
        </div>
        <p className="hint">{a.wordsCopyNote}</p>
      </div>
      <p>{a.wordsHide}</p>
      <div>
        <p className="soft">{a.wordsAlias}</p>
        <p className="big-alias">
          <bdi>{alias}</bdi>
        </p>
      </div>
      <ol className={`words ltr ${t.dir === "rtl" ? "words-by-number" : ""}`} lang="en">
        {words.map((w, i) => (
          <li key={i}>
            <span>{i + 1}</span>
            <b>{w}</b>
            <span className="word-number">{wordNumber(w)}</span>
          </li>
        ))}
      </ol>
      <Check
        label={a.wordsSaved}
        checked={saved}
        onChange={(e) => setSaved(e.target.checked)}
        error={tried && !saved ? a.wordsSavedBad : null}
      />
      <div className="row">
        <Button type="submit" variant="primary">
          {t.common.continue}
        </Button>
        <Button onClick={onBack}>{t.common.back}</Button>
      </div>
      {skip && skipping && (
        <Dialog
          title={a.wordsSkipTitle}
          onClose={() => setSkipping(false)}
          actions={
            <>
              <Button variant="primary" busy={skip.busy} busyLabel={a.creating} onClick={skip.onSkip}>
                {a.wordsSkipYes}
              </Button>
              <Button onClick={() => setSkipping(false)}>{t.common.back}</Button>
            </>
          }
        >
          <p>{a.wordsSkipBody}</p>
          <p>{a.wordsSkipLater}</p>
          <ErrorNotice error={skip.error} />
        </Dialog>
      )}
    </form>
  );
}

export function CheckWords({
  words,
  busy,
  error,
  onDone,
  onBack,
  submitLabel,
}: {
  words: string[];
  busy: boolean;
  error: string | null;
  onDone: () => void;
  onBack: () => void;
  submitLabel?: string;
}) {
  const t = useT();
  const a = t.auth;
  const asked = useMemo(() => pickChallenge(12), []);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [tried, setTried] = useState(false);
  const right = (n: number) => normalize(answers[n] ?? "") === words[n];
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (asked.every(right)) onDone();
    else focusInvalid(e.currentTarget);
  };
  return (
    <form className="stack form" noValidate onSubmit={submit}>
      <p>{a.checkBody}</p>
      {asked.map((n) => (
        <TextField
          key={n}
          label={a.word(n + 1)}
          value={answers[n] ?? ""}
          onChange={(e) => setAnswers({ ...answers, [n]: e.target.value })}
          error={tried && !right(n) ? a.checkBad(n + 1) : null}
          dir="ltr"
          lang="en"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      ))}
      <ErrorNotice error={error} />
      <div className="row">
        <Button type="submit" variant="primary" busy={busy} busyLabel={a.creating}>
          {submitLabel ?? a.createAccount}
        </Button>
        <Button onClick={onBack}>{t.common.back}</Button>
      </div>
    </form>
  );
}
