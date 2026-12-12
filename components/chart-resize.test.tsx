import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GroupedBarChart, LineChart } from "./charts";

const props = { labels: ["1", "2"], format: String, axis: String, ariaLabel: "Chart" };
const data = (v: number) => [{ name: "Income", values: [v, v], className: "fill-income" }];

describe("chart width", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([["bar", GroupedBarChart], ["line", LineChart]] as const)("the %s chart measures again after a period with no data", (_, Chart) => {
    let width = 900;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ width }) as DOMRect);
    const view = render(<Chart {...props} series={data(5)} />);
    const drawn = () => view.getByRole("img", { name: "Chart" }).getAttribute("width");
    expect(drawn()).toBe("900");

    view.rerender(<Chart {...props} series={data(0)} />); // empty month
    width = 700; // the window changed meanwhile
    view.rerender(<Chart {...props} series={data(5)} />);
    expect(drawn()).toBe("700");
  });

  it("measures a chart whose first period was empty", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 1200 } as DOMRect);
    const view = render(<GroupedBarChart {...props} series={data(0)} />);
    view.rerender(<GroupedBarChart {...props} series={data(5)} />);
    expect(view.getByRole("img", { name: "Chart" }).getAttribute("width")).toBe("1200");
  });
});
