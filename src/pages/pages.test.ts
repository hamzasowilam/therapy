// @vitest-environment jsdom
import { act, createElement, type FunctionComponent, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../components/feedback";
import { loadWords } from "../i18n";
import Match from "./Match";
import Signup from "./Signup";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let page: HTMLElement;
const show = (node: ReactNode) => act(async () => root.render(createElement(MemoryRouter, null, node)));
const wait = (ms = 0) => act(() => new Promise<void>((done) => setTimeout(done, ms)));
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click());
const submit = async () => {
  await act(async () => page.querySelector("form")!.requestSubmit());
  await wait();
};

beforeAll(loadWords);
beforeEach(() => {
  page = document.body.appendChild(document.createElement("div"));
  page.id = "main";
  root = createRoot(page);
  globalThis.scrollTo = vi.fn() as typeof scrollTo;
  // current browsers answer with a promise, and a page that hands it back to React breaks when it changes
  Element.prototype.scrollIntoView = (() => Promise.resolve()) as unknown as Element["scrollIntoView"];
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

describe("matching questions", () => {
  it("shows people to call when the box about self-harm is ticked, and the questions go on", async () => {
    await show(createElement(Match));
    await click(page.querySelector(".choice input"));
    await click(page.querySelector(".check input"));
    expect(page.querySelector(".help-panel a[href='tel:16328']")).not.toBeNull();
    await submit();
    expect(page.querySelector(".help-panel")).toBeNull();
    expect(page.querySelector(".help-line a[href='tel:16328']")).not.toBeNull();
    expect(page.querySelectorAll("input[type=radio]").length).toBeGreaterThan(3); // the second question
  });
});

describe("a form that is refused", () => {
  it("moves to the first field to correct, and says its message again when the focus is there already", async () => {
    await show(createElement(Signup));
    await submit();
    const field = document.activeElement!;
    const message = document.getElementById(field.getAttribute("aria-describedby")!.split(" ")[0])!.textContent;
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(page.querySelector("[data-said]")).toBeNull();
    await submit();
    await wait(120);
    expect(document.activeElement).toBe(field);
    expect(page.querySelector("[role=alert][data-said]")!.textContent).toBe(message);
  });
});

describe("a page that breaks", () => {
  it("puts the focus on what happened and keeps the hotline in reach", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const Broken: FunctionComponent = () => {
      throw new Error("broken");
    };
    await show(createElement(ErrorBoundary, null, createElement(Broken)));
    await wait();
    expect(document.activeElement?.tagName).toBe("H1");
    expect(page.querySelector("a[href='tel:16328']")).not.toBeNull();
  });
});
