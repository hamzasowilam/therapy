import { Link } from "react-router";
import { Empty } from "../components/feedback";
import { Page } from "../components/Shell";
import { useT } from "../i18n";
import { useTitle } from "../lib/hooks";

export default function Missing() {
  const t = useT();
  useTitle();
  return (
    <Page narrow>
      <Empty page title={t.missing.title}>
        <p>{t.missing.body}</p>
        <Link className="btn btn-primary" to="/">
          {t.missing.home}
        </Link>
      </Empty>
    </Page>
  );
}
