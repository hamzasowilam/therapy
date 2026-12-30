import { useNavigate, useSearchParams } from "react-router";
import { Button } from "../components/form";
import { Page } from "../components/Shell";
import { useT } from "../i18n";
import { api } from "../lib/api";

export default function DemoPay() {
  const d = useT().demo;
  const nav = useNavigate();
  const [params] = useSearchParams();
  const pay = async () => {
    await api("/demo/pay", { method: "POST", json: { id: params.get("booking") } });
    nav("/bookings?success=true");
  };
  return (
    <Page narrow>
      <div className="stack">
        <h1>{d.payTitle}</h1>
        <p>{d.payBody}</p>
        <div className="row">
          <Button variant="primary" onClick={() => void pay()}>
            {d.paySuccess}
          </Button>
          <Button onClick={() => nav("/bookings?success=false")}>{d.payFail}</Button>
        </div>
      </div>
    </Page>
  );
}
