import "@fontsource-variable/manrope/wght.css";
import "@fontsource-variable/alexandria/wght.css";
import "@fontsource-variable/reem-kufi/wght.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/shell.css";
import "./styles/pages.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router";
import App from "./App";
import { loadWords } from "./i18n";
import { restore } from "./lib/auth";
import { reportError, watchErrors } from "./lib/report";
import "./lib/theme";

watchErrors();
void restore(); // once, outside React: refresh tokens are single-use
const Router = import.meta.env.VITE_HASH_ROUTER ? HashRouter : BrowserRouter;
const root = document.getElementById("root")!;
loadWords().then(
  () =>
    createRoot(root).render(
      <StrictMode>
        <Router>
          <App />
        </Router>
      </StrictMode>,
    ),
  (error: unknown) => {
    reportError("load", error);
    // Without its words the site has nothing to show, so these are written here, in both languages.
    const p = document.createElement("p");
    p.style.cssText = "padding: 2rem; white-space: pre-line";
    p.dir = "auto";
    p.textContent =
      "لم يكتمل تحميل الصفحة. أعد تحميلها. للدعم النفسي في مصر اتصل على 16328، وللإسعاف 123.\n\n" +
      "This page didn’t load completely. Please reload it. For mental health support in Egypt call 16328. For an ambulance call 123.";
    root.append(p);
  },
);
