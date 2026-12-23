import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Transaction } from "@/lib/api/types";
import { T0, baseRoutes } from "@/test/fixtures";
import { errorResponse, mockFetch, optionValuesOf, renderWithClient, selectOption } from "@/test/utils";
import { TransfersView } from "./transfers-view";

const tx = (id: string, note: string): Transaction => ({ ...T0, id, accountId: "a-cash", categoryId: "c-food", kind: "expense", amountMinor: 10_000, currency: "THB", fxRate: 1, baseAmountMinor: 10_000, occurredAt: "2024-03-01T05:00:00.000Z", occurredOn: "2024-03-01", note, transferGroupId: null, recurringId: null });
const MOVE = "/categories/c-food/move-transactions";
const routes = (count = 2) => ({
  ...baseRoutes,
  "GET /transactions": ({ url }: { url: URL }) => ({ data: url.searchParams.get("categoryId") === "c-food" && count ? [tx("t1", "lunch"), tx("t2", "dinner")] : [], meta: { nextCursor: null } }),
  "GET /transactions/summary": { data: { baseCurrency: "THB", incomeMinor: 0, expenseMinor: count * 10_000, netMinor: -count * 10_000, count } },
  [`POST ${MOVE}`]: { data: { fromCategoryId: "c-food", toCategoryId: "c-rent", moved: count } } as unknown,
});
async function chooseFood() {
  renderWithClient(<TransfersView />);
  await userEvent.click(screen.getByRole("radio", { name: "Category transfer" }));
  await selectOption(await screen.findByLabelText("From category"), "c-food");
}

describe("category transfer", () => {
  it("lists the category's whole history, then moves it once confirmed", async () => {
    const m = mockFetch(routes());
    await chooseFood();
    expect(await screen.findByText(/lunch/)).toBeInTheDocument();
    expect(screen.getByText(/dinner/)).toBeInTheDocument();
    const listed = m.urls("/transactions").filter((u) => u.includes("categoryId=c-food"));
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.every((u) => !u.includes("from="))).toBe(true); // all dates, not just this month

    const button = screen.getByRole("button", { name: "Transfer 2 records" });
    expect(button).toBeDisabled();
    // only other categories of the same kind
    expect(await optionValuesOf(screen.getByLabelText("Transfer to category"))).toEqual(["", "c-rent"]);
    await selectOption(screen.getByLabelText("Transfer to category"), "c-rent");
    await userEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: "Transfer all records?" });
    expect(dialog).toHaveTextContent('2 records will move from "Food" to "Rent"');
    expect(m.last("POST", MOVE)).toBeUndefined();
    await userEvent.click(within(dialog).getByRole("button", { name: "Transfer" }));
    await waitFor(() => expect(m.last("POST", MOVE)?.body).toEqual({ toCategoryId: "c-rent" }));
    expect(await screen.findByText("2 records moved to Rent")).toBeInTheDocument();
    expect(await screen.findByText("Choose a category to see all of its records.")).toBeInTheDocument();
  });

  it("changes nothing when the confirmation is cancelled", async () => {
    const m = mockFetch(routes());
    await chooseFood();
    await selectOption(await screen.findByLabelText("Transfer to category"), "c-rent");
    await userEvent.click(screen.getByRole("button", { name: "Transfer 2 records" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(m.last("POST", MOVE)).toBeUndefined();
  });

  it("keeps the selection when the move fails", async () => {
    const m = mockFetch({ ...routes(), [`POST ${MOVE}`]: () => errorResponse(422, "invalid_category", "Category not found") });
    await chooseFood();
    await selectOption(await screen.findByLabelText("Transfer to category"), "c-rent");
    await userEvent.click(screen.getByRole("button", { name: "Transfer 2 records" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Transfer" }));
    await waitFor(() => expect(m.last("POST", MOVE)).toBeDefined());
    await waitFor(() => expect(screen.getByText("Transfer 2 records").closest("button")).toBeEnabled());
    expect(screen.queryByText(/moved to/)).not.toBeInTheDocument();
  });

  it("offers no transfer for a category without records", async () => {
    mockFetch(routes(0));
    await chooseFood();
    expect(await screen.findByText("No records in Food.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Transfer to category")).not.toBeInTheDocument();
  });
});
