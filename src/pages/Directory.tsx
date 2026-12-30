import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { create } from "zustand";
import { Empty, LoadError, Loading } from "../components/feedback";
import { Button, CheckGroup, Select, TextField } from "../components/form";
import { Page } from "../components/Shell";
import { TherapistRow } from "../components/TherapistRow";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { applyFilters, NO_FILTERS, type Filters } from "../lib/directory";
import { useFormat } from "../lib/format";
import { useLoad, useTitle } from "../lib/hooks";
import { SPECIALTIES, type DirectoryEntry } from "../lib/types";
import { professionOf, topicsOf } from "../lib/words";

// In memory only, never in the address bar: "?specialty=trauma" would stay in the browser history.
const useFilters = create<Filters>(() => NO_FILTERS);
const set = (p: Partial<Filters>) => useFilters.setState(p);

const activeCount = (f: Filters) =>
  f.specialties.length + Number(f.language !== "any") + Number(f.gender !== "any") + Number(f.maxPrice !== null);

function FilterForm({ prices }: { prices: number[] }) {
  const t = useT();
  const f = useFormat();
  const d = t.directory;
  const filters = useFilters();
  const [open, setOpen] = useState(false);
  const active = activeCount(filters);
  return (
    <aside className="filters" aria-label={d.filters}>
      <TextField label={d.search} type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} />
      <Button className="filters-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {d.filters}
        {active > 0 && ` (${active})`}
      </Button>
      <div className={`filters-body stack ${open ? "is-open" : ""}`}>
        <CheckGroup
          legend={d.specialty}
          value={filters.specialties}
          onChange={(specialties) => set({ specialties })}
          options={topicsOf([...SPECIALTIES]).map((s) => ({ value: s, label: t.specialties[s] }))}
        />
        <Select label={d.language} value={filters.language} onChange={(e) => set({ language: e.target.value as Filters["language"] })}>
          <option value="any">{d.anyLanguage}</option>
          <option value="ar">{t.languages.ar}</option>
          <option value="en">{t.languages.en}</option>
        </Select>
        <Select label={d.gender} value={filters.gender} onChange={(e) => set({ gender: e.target.value as Filters["gender"] })}>
          <option value="any">{d.anyone}</option>
          <option value="female">{d.women}</option>
          <option value="male">{d.men}</option>
        </Select>
        {prices.length > 1 && (
          <Select
            label={d.maxPrice}
            value={filters.maxPrice ?? ""}
            onChange={(e) => set({ maxPrice: e.target.value ? +e.target.value : null })}
          >
            <option value="">{d.anyPrice}</option>
            {prices.map((p) => (
              <option key={p} value={p}>
                {f.egp(p)}
              </option>
            ))}
          </Select>
        )}
        <p className="small soft">{d.private}</p>
      </div>
    </aside>
  );
}

function Results({ all }: { all: DirectoryEntry[] }) {
  const t = useT();
  const d = t.directory;
  const filters = useFilters();
  const shown = useMemo(() => {
    const words = (x: DirectoryEntry) =>
      [x.display_name, x.bio, professionOf(t, x), ...x.specialties.map((s) => t.specialties[s])].join(" ");
    return applyFilters(all, filters, words);
  }, [all, filters, t]);
  const count = useRef<HTMLParagraphElement>(null);
  // Said after every change, also when the number stays the same, once they have stopped typing.
  const [said, setSaid] = useState("");
  const first = useRef(true);
  const news = `${d.count(shown.length)}. ${d.sorts[filters.sort]}`;
  useEffect(() => {
    if (first.current) return void (first.current = false);
    setSaid("");
    const i = setTimeout(() => setSaid(news), 600);
    return () => clearTimeout(i);
  }, [filters, news]);
  const clear = () => {
    set({ ...NO_FILTERS, sort: filters.sort });
    count.current?.focus(); // the button they pressed is about to go
  };

  if (!all.length)
    return (
      <Empty title={d.noneTitle}>
        <p>{d.noneBody}</p>
      </Empty>
    );
  return (
    <>
      <div className="row row-between directory-bar">
        <div className="row">
          <p ref={count} tabIndex={-1}>
            {d.count(shown.length)}
          </p>
          <span className="sr-only" role="status">
            {said}
          </span>
          {(activeCount(filters) > 0 || filters.q) && (
            <Button variant="text" small onClick={clear}>
              {d.clear}
            </Button>
          )}
        </div>
        <label className="sort">
          <span>{d.sort}</span>
          <select className="input" value={filters.sort} onChange={(e) => set({ sort: e.target.value as Filters["sort"] })}>
            {(Object.keys(d.sorts) as Filters["sort"][]).map((s) => (
              <option key={s} value={s}>
                {d.sorts[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {shown.length ? (
        <ul className="t-list">
          {shown.map((x) => (
            <TherapistRow key={x.id} therapist={x} nextSlot={x.next_slot} />
          ))}
        </ul>
      ) : (
        <Empty title={d.emptyTitle}>
          <p>{d.emptyBody}</p>
          <div className="row">
            <Button variant="primary" onClick={clear}>
              {d.clear}
            </Button>
            <Link className="btn btn-text" to="/match">
              {t.nav.match}
            </Link>
          </div>
        </Empty>
      )}
    </>
  );
}

export default function Directory() {
  const d = useT().directory;
  useTitle(d.pageTitle);
  const { data, error, reload } = useLoad(() => api<DirectoryEntry[]>("/therapists", { auth: false }), []);
  const prices = useMemo(() => [...new Set((data ?? []).map((x) => x.session_price_piasters))].sort((a, b) => a - b), [data]);
  return (
    <Page>
      <div className="page-head">
        <h1>{d.title}</h1>
        <p>{d.lead}</p>
      </div>
      <div className="directory">
        <FilterForm prices={prices} />
        <section aria-label={d.title}>
          {error ? <LoadError error={error} retry={reload} /> : data ? <Results all={data} /> : <Loading blocks={5} height="8.5rem" />}
        </section>
      </div>
    </Page>
  );
}
