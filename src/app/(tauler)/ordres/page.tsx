"use client";
import { ClipboardCheck, Download, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { PageTitle, useApp } from "@/components/app";
import { OrderCard } from "@/components/orders";
import { Button, Dialog, Empty, Loading, cx, useAction } from "@/components/ui";
import { api, useApi } from "@/lib/client";
import { ORDER_STATUSES, type OrderStatusId } from "@/lib/domain";
import { plural } from "@/lib/format";
import type { WorkOrder } from "@/lib/types";

const COLS: OrderStatusId[] = ["pendent", "en_curs", "feta"];
const NONE: Partial<Record<OrderStatusId, string>> = { pendent: "No hi ha feina pendent", en_curs: "Ningú hi treballa ara", feta: "Encara cap d'acabada" };

export default function Ordres() {
  const { orgs, can, user } = useApp();
  const { data } = useApi<WorkOrder<string>[]>("/api/orders");
  const [orgId, setOrg] = useState("");
  const [exporting, setExporting] = useState(false);
  const [col, setCol] = useState<OrderStatusId>("pendent");
  const [sync, setSync] = useState<{ updated: number; unchanged: number; resolved: string[]; errors: string[] } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();
  if (!data) return <Loading rows={6} />;
  const importCsv = (f: File | undefined) => f && run(async () => { const fd = new FormData(); fd.set("file", f); setSync(await api("/api/import/rosmiman", { form: fd })); });
  const list = data.filter((o) => !orgId || o.orgId === orgId);
  const pending = data.filter((o) => !o.rosmiman.exportedAt && o.status !== "cancellada").length;
  const used = orgs.filter((o) => data.some((x) => x.orgId === o._id));
  return (
    <>
      <PageTitle title="Ordres de treball" sub="Una ordre per impacte. Cada pas que marques actualitza la incidència i, quan l'ordre es tanca, la incidència queda resolta.">
        {user.role !== "extern" && (
          <select aria-label="Filtra per equip" className="field !w-auto" value={orgId} onChange={(e) => setOrg(e.target.value)}>
            <option value="">Tots els equips</option>{used.map((o) => <option key={o._id} value={o._id}>{o.name}</option>)}
          </select>
        )}
        {can("actualitza") && user.role !== "extern" && <>
          <Button busy={busy} onClick={() => file.current?.click()} title="CSV de ROSMIMAN amb OT_EMBAT o REF_ROSMIMAN i ESTADO"><Upload size={17} />Llegeix l'estat de ROSMIMAN</Button>
          <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { importCsv(e.target.files?.[0]); e.target.value = ""; }} />
          <Button variant="brand" onClick={() => setExporting(true)}><Download size={17} />Porta-les a ROSMIMAN{pending > 0 && ` (${pending})`}</Button>
        </>}
      </PageTitle>
      <div role="tablist" aria-label="Estat" className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-sunken p-1 lg:hidden">
        {COLS.map((c) => <button key={c} type="button" role="tab" aria-selected={col === c} onClick={() => setCol(c)} className={cx("min-h-10 rounded-lg font-semibold", col === c ? "bg-surface shadow-sm" : "text-muted")}>{ORDER_STATUSES[c].label} {list.filter((o) => o.status === c).length}</button>)}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {COLS.map((c) => {
          const xs = list.filter((o) => o.status === c);
          return (
            <section key={c} className={cx("min-w-0 rounded-2xl bg-sunken p-3", col !== c && "max-lg:hidden")}>
              <h2 className="mb-3 flex items-baseline gap-2 px-1 text-[1.1rem] max-lg:sr-only">{ORDER_STATUSES[c].label}<span className="tnum font-medium text-muted">{xs.length}</span></h2>
              <div className="grid gap-3">{xs.length ? xs.slice(0, 40).map((o) => <OrderCard key={o._id} o={o} />) : <Empty icon={<ClipboardCheck size={26} />} title={NONE[c]!} />}</div>
            </section>
          );
        })}
      </div>
      <Dialog open={!!sync} onClose={() => setSync(null)} title="Estat llegit de ROSMIMAN" footer={<Button variant="primary" onClick={() => setSync(null)}>D'acord</Button>}>
        {sync && <>
          <p>{plural(sync.updated, "ordre actualitzada", "ordres actualitzades")}, {plural(sync.unchanged, "sense canvis", "sense canvis")}.{sync.resolved.length > 0 && ` ${plural(sync.resolved.length, "incidència ha passat", "incidències han passat")} a resolta: falta que el SAC les comprovi.`}</p>
          {sync.errors.length > 0 && <ul className="list-disc rounded-lg bg-warn-soft py-2 pr-3 pl-7 text-warn">{sync.errors.slice(0, 12).map((e) => <li key={e}>{e}</li>)}</ul>}
        </>}
      </Dialog>
      <Dialog open={exporting} onClose={() => setExporting(false)} title="Porta les ordres a ROSMIMAN">
        <p>Es baixa un fitxer CSV amb una fila per ordre (1 impacte = 1 ordre), per importar-lo a ROSMIMAN. Quan ROSMIMAN les tanqui, torna'n a llegir l'estat amb «Llegeix l'estat de ROSMIMAN»: les ordres tancades deixen la incidència resolta.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <a href="/api/export/rosmiman" download onClick={() => setExporting(false)} aria-disabled={!pending} className={cx("rounded-xl border border-brand bg-brand-soft p-4 text-brand", !pending && "pointer-events-none opacity-50")}><b className="block font-semibold">Només les noves</b>{plural(pending, "ordre pendent", "ordres pendents")}</a>
          <a href="/api/export/rosmiman?all=1" download onClick={() => setExporting(false)} className="rounded-xl border border-line p-4 hover:bg-sunken"><b className="block font-semibold">Totes</b><span className="text-muted">També les que ja s'han exportat</span></a>
        </div>
      </Dialog>
    </>
  );
}
