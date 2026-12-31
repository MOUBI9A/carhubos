import type { ContractData } from './types';

/** The text of the contract on a screen: the same words as on the PDF, in the language of the agency. */
export function ContractPaper({ data, title, rules }: { data: ContractData; title: string; rules: string }) {
  const { address, phone, ice } = data.agency;
  const who = [address, phone, ice && `ICE ${ice}`].filter((w): w is string => !!w);
  return (
    <div dir={data.locale === 'ar' ? 'rtl' : 'ltr'} lang={data.locale} className="text-start text-[0.9375rem] leading-relaxed text-foreground">
      <p className="text-lg font-semibold">{data.agency.name}</p>
      {who.length > 0 && <p className="text-sm text-text-muted">{who.map((w, i) => <span key={w}>{i > 0 && ', '}<bdi>{w}</bdi></span>)}</p>}
      <p className="mt-2 text-sm text-text-muted">{title} <bdi dir="ltr">{data.ref}</bdi>, {data.madeOn}</p>
      <div className="mt-5 grid gap-x-10 gap-y-7 sm:grid-cols-2">
        {data.sections.map((s) => (
          <section key={s.title}>
            <h3 className="border-b border-foreground/70 pb-1.5 font-semibold">{s.title}</h3>
            <dl>
              {s.rows.map((r) => (
                <div key={r.label} className="flex justify-between gap-4 border-b border-hairline py-2">
                  <dt className="text-text-muted">{r.label}</dt>
                  <dd className={r.strong ? 'text-end font-semibold' : 'text-end'}><bdi>{/^_+$/.test(r.value) ? (r.empty ?? '—') : r.value}</bdi></dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <h3 className="mt-7 border-b border-foreground/70 pb-1.5 font-semibold">{rules}</h3>
      <ol className="mt-3 list-decimal space-y-2 ps-5 marker:text-text-muted">
        {data.terms.map((t, i) => <li key={i}>{t}</li>)}
      </ol>
    </div>
  );
}
