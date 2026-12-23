"use client";
import { useState } from "react";
import { call, client } from "@/lib/api/client";
import { invalidateLedger, qk, useAccounts, useCategories, useMe, useMutate, useTags, useTransactionSummary, useTransactions } from "@/lib/api/hooks";
import type { Category } from "@/lib/api/types";
import { formatMoney } from "@/lib/money";
import { toast } from "@/lib/toast";
import { useConfirm } from "./feedback";
import { TransactionRow } from "./transaction-row";
import { Button, Card, Empty, ErrorNote, Field, ListSkeleton, Select, SCROLL_LIST } from "./ui";

const records = (n: number) => `${n} ${n === 1 ? "record" : "records"}`;
const option = (c: Category) => <option key={c.id} value={c.id}>{c.icon ? `${c.icon} ` : ""}{c.name}</option>;

/** Moves the whole history of one category to another: pick a category, review its records, pick the target, confirm. */
export function CategoryTransfer() {
  const categories = useCategories();
  const [fromId, setFromId] = useState("");
  const from = categories.data?.find((c) => c.id === fromId);

  if (categories.isPending) return <ListSkeleton rows={5} />;
  if (categories.error) return <ErrorNote error={categories.error} retry={() => categories.refetch()} />;
  const group = (kind: Category["kind"], label: string) => {
    const items = categories.data.filter((c) => c.kind === kind);
    return items.length > 0 && <optgroup label={label}>{items.map(option)}</optgroup>;
  };
  return (
    <div className="space-y-4">
      <Card>
        <Field label="From category">
          <Select value={from ? fromId : ""} onChange={(e) => setFromId(e.target.value)}>
            <option value="">Choose a category</option>
            {group("expense", "Expense")}
            {group("income", "Income")}
          </Select>
        </Field>
      </Card>
      {/* remounted per category, so one category's totals can never be confirmed for another */}
      {from ? <CategoryRecords key={from.id} from={from} categories={categories.data} onDone={() => setFromId("")} /> : <Empty>Choose a category to see all of its records.</Empty>}
    </div>
  );
}

function CategoryRecords({ from, categories, onDone }: { from: Category; categories: Category[]; onDone: () => void }) {
  const confirm = useConfirm();
  const { data: me } = useMe();
  const accounts = useAccounts();
  const tags = useTags();
  const list = useTransactions({ categoryId: from.id });
  const totals = useTransactionSummary({ categoryId: from.id });
  const [toId, setToId] = useState("");
  const targets = categories.filter((c) => c.kind === from.kind && c.id !== from.id && !c.archived);
  const to = targets.find((c) => c.id === toId);
  const move = useMutate(
    (toCategoryId: string) => call(client.POST("/categories/{id}/move-transactions", { params: { path: { id: from.id } }, body: { toCategoryId } })),
    (qc) => Promise.all([invalidateLedger(qc), qc.invalidateQueries({ queryKey: qk.reports })]),
  );
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const count = totals.data?.count ?? 0;

  async function submit() {
    if (!to) return;
    const ok = await confirm({
      title: "Transfer all records?",
      message: `${records(count)} will move from "${from.name}" to "${to.name}". Amounts, dates and account balances stay the same. This can't be undone in one step.`,
      confirmLabel: "Transfer",
    });
    if (!ok) return;
    try {
      const { data } = await move.mutateAsync(to.id);
      toast.success(`${records(data.moved)} moved to ${to.name}`);
      onDone();
    } catch { /* the failure toast is raised centrally */ }
  }

  if (list.isPending || totals.isPending) return <ListSkeleton rows={6} />;
  if (!list.data || !totals.data) return <ErrorNote error={list.error ?? totals.error} retry={() => { void list.refetch(); void totals.refetch(); }} />;
  if (count === 0) return <Empty>No records in {from.name}.</Empty>;
  return (
    <>
      <Card>
        {targets.length === 0 ? <p className="text-sm text-muted">There is no other {from.kind} category to transfer to. Add one first.</p> : (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1">
              <Field label="Transfer to category">
                <Select value={to ? toId : ""} onChange={(e) => setToId(e.target.value)} disabled={move.isPending}>
                  <option value="">Choose a category</option>
                  {targets.map(option)}
                </Select>
              </Field>
            </div>
            <Button onClick={() => void submit()} disabled={!to} loading={move.isPending}>Transfer {records(count)}</Button>
          </div>
        )}
      </Card>
      <Card className="p-3">
        <div className="mb-1 flex items-center justify-between gap-3 px-2 text-xs text-muted">
          <span className="font-medium">{records(count)} in {from.name}</span>
          <span className="tabular-nums">{formatMoney(from.kind === "income" ? totals.data.incomeMinor : totals.data.expenseMinor, totals.data.baseCurrency)}</span>
        </div>
        <div className={SCROLL_LIST}>
          <ul className="divide-y divide-border px-2">
            {rows.map((t) => <TransactionRow key={t.id} tx={t} showDate categories={categories} accounts={accounts.data} tags={tags.data} baseCurrency={me?.baseCurrency ?? totals.data.baseCurrency} />)}
          </ul>
          {list.hasNextPage && <div className="py-2 text-center"><Button variant="ghost" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{list.isFetchingNextPage ? "Loading…" : "Load more"}</Button></div>}
        </div>
      </Card>
    </>
  );
}
