import type { ReactNode } from "react";
import { explorerTx } from "../lib/config";
import type { Ev } from "../lib/evidence";

export default function RecordedRun({ title, children, receipts, actions }: {
  title: string;
  children: ReactNode;
  receipts: Ev[];
  actions: ReactNode;
}) {
  return (
    <section className="panel pad" aria-labelledby="recorded-run-title" style={{ marginBottom: 24 }}>
      <h2 id="recorded-run-title">{title}</h2>
      <p className="muted small" style={{ margin: "8px 0 14px" }}>{children}</p>
      <ul style={{ paddingInlineStart: 24, display: "grid", gap: 8 }}>
        {receipts.map((receipt) => (
          <li key={receipt.hash}>
            <a href={explorerTx(receipt.hash)}>{receipt.what}</a>
          </li>
        ))}
      </ul>
      <div className="row" style={{ marginTop: 18, flexWrap: "wrap" }}>{actions}</div>
    </section>
  );
}
