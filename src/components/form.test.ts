import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RadioGroup, type Option } from "./form";

const html = (options: Option<string>[]) =>
  renderToStaticMarkup(createElement(RadioGroup, { legend: "Pick", options, value: "a", onChange: () => {} }));

describe("a group of choices", () => {
  it("shows every choice when they have no parts", () => {
    const out = html([
      { value: "a", label: "One" },
      { value: "b", label: "Two" },
    ]);
    expect(out.match(/type="radio"/g)).toHaveLength(2);
  });
  it("shows each choice once, under the name of its part", () => {
    const out = html([
      { value: "a", label: "10:00", group: "Morning" },
      { value: "b", label: "11:00", group: "Morning" },
      { value: "c", label: "17:00", group: "Evening" },
    ]);
    expect(out.match(/type="radio"/g)).toHaveLength(3);
    expect(out.match(/role="group"/g)).toHaveLength(2);
    expect(out.indexOf("Evening")).toBeGreaterThan(out.indexOf("11:00"));
  });
});
