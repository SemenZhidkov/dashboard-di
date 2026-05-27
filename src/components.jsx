// Shared UI primitives for the DI dashboard.
// Exported on window for cross-file access.

const { useState, useEffect, useMemo, useRef, useLayoutEffect } = React;

// ---------- formatters ----------
const fmt0 = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });
const fmt1 = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });
const fmt2 = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });

const fmtInt = (n) => (n == null || Number.isNaN(n) ? "—" : fmt0.format(n));
const fmtNum = (n, d = 1) => (n == null || Number.isNaN(n) ? "—" : (d === 0 ? fmt0 : d === 1 ? fmt1 : fmt2).format(n));
const fmtPct = (n, d = 0) => {
  if (n == null || Number.isNaN(n)) return "—";
  return (d === 0 ? fmt0 : fmt1).format(n * 100) + "%";
};
const fmtSignedPct = (n, d = 1) => {
  if (n == null || Number.isNaN(n)) return "—";
  const v = (d === 0 ? fmt0 : fmt1).format(n * 100);
  return (n > 0 ? "+" : n < 0 ? "" : "±") + v + "%";
};
const fmtSigned = (n) => {
  if (n == null || Number.isNaN(n)) return "—";
  if (n === 0) return "±0";
  return (n > 0 ? "+" : "") + fmt0.format(n);
};
const fmtMin = (n) => (n == null || Number.isNaN(n) ? "—" : fmt0.format(n) + " мин");

// ---------- AnimatedNumber ----------
// Counts up from 0 to target on first mount; reflects target immediately on updates.
function AnimatedNumber({ value, format = fmtInt, duration = 800, delay = 0 }) {
  const [n, setN] = useState(typeof value === "number" && isFinite(value) ? 0 : value);
  const mounted = useRef(false);

  useEffect(() => {
    if (typeof value !== "number" || !isFinite(value)) {
      setN(value);
      return;
    }
    const target = value;
    const from = mounted.current ? n : 0;
    mounted.current = true;
    if (from === target) {
      setN(target);
      return;
    }
    let cancelled = false;
    const startAt = Date.now() + delay;
    let lastTick = 0;
    const step = () => {
      if (cancelled) return;
      const t = Date.now();
      if (t < startAt) {
        setTimeout(step, Math.min(20, startAt - t));
        return;
      }
      const p = Math.min(1, (t - startAt) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(from + (target - from) * eased);
      if (p < 1) setTimeout(step, 24);
    };
    // Fallback safety: ensure value is at least set within reasonable time.
    const safety = setTimeout(() => { if (!cancelled) setN(target); }, duration + delay + 400);
    step();
    return () => { cancelled = true; clearTimeout(safety); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration, delay]);

  return <span>{format(n)}</span>;
}

// ---------- Sparkline ----------
function Sparkline({ values, color = "var(--accent)", width = 120, height = 28, fill = true, baseline = false }) {
  const data = values && values.length ? values : [0, 0];
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const stepX = (width - 2) / Math.max(1, data.length - 1);
  const points = data.map((v, i) => {
    const x = 1 + i * stepX;
    const y = height - 2 - ((v - min) / span) * (height - 4);
    return [x, y];
  });
  const path = points.map(([x, y], i) => (i === 0 ? `M${x},${y}` : `L${x},${y}`)).join(" ");
  const area = `${path} L${points[points.length - 1][0]},${height} L${points[0][0]},${height} Z`;
  const last = points[points.length - 1];

  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" width={width} height={height}>
      {fill && <path d={area} fill={color} opacity="0.12" />}
      {baseline && (
        <line x1="0" x2={width} y1={height / 2} y2={height / 2} stroke="var(--line)" strokeDasharray="2 3" />
      )}
      <path d={path} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      {last && <circle cx={last[0]} cy={last[1]} r="2.2" fill={color} />}
    </svg>
  );
}

// ---------- Pill ----------
function Pill({ tone = "neutral", children, dot = true }) {
  const cls = ["pill", tone === "good" ? "good" : tone === "warn" ? "warn" : tone === "bad" ? "bad" : tone === "info" ? "info" : tone === "violet" ? "violet" : ""].filter(Boolean).join(" ");
  return (
    <span className={cls}>
      {dot && <span className="dot" />}
      {children}
    </span>
  );
}

// ---------- KPI card ----------
function KpiCard({ eyebrow, value, unit, hint, hintMono, delta, deltaTone, spark, sparkColor, accent, dark, onClick, format = fmtInt, index = 0 }) {
  const dt = delta && typeof delta === "number" ? (delta > 0 ? "up" : delta < 0 ? "down" : "flat") : "flat";
  const klass = ["card", "fade-in", `d${Math.min(6, index + 1)}`, dark ? "dark" : "", accent ? "accent" : "", onClick ? "clickable" : ""].filter(Boolean).join(" ");
  return (
    <div className={klass} onClick={onClick} style={onClick ? { cursor: "pointer" } : null}>
      <div className="card-eyebrow">
        <span>{eyebrow}</span>
        {delta !== undefined && delta !== null && (
          <span className={`delta ${deltaTone || dt}`}>
            <span style={{ fontSize: 9 }}>{dt === "up" ? "▲" : dt === "down" ? "▼" : "■"}</span>
            <span>{typeof delta === "number" ? fmtSignedPct(delta) : delta}</span>
          </span>
        )}
      </div>
      <div className="card-value">
        <AnimatedNumber value={value} format={format} delay={index * 60} />
        {unit && <span className="unit">{unit}</span>}
      </div>
      {spark && <Sparkline values={spark} color={sparkColor || "var(--accent)"} />}
      {(hint || hintMono) && (
        <div className="card-hint">
          {hint && <span>{hint}</span>}
          {hintMono && <span className="mono">{hintMono}</span>}
        </div>
      )}
    </div>
  );
}

// ---------- Chart card ----------
function ChartCard({ title, sub, actions, children, dense, className }) {
  return (
    <section className={`chart-card ${className || ""}`}>
      <header className="chart-head">
        <div>
          <h3 className="title">{title}</h3>
          {sub && <div className="sub">{sub}</div>}
        </div>
        {actions && <div className="actions">{actions}</div>}
      </header>
      <div className="chart-body" style={dense ? { padding: 0 } : null}>{children}</div>
    </section>
  );
}

// ---------- Table ----------
function DataTable({
  title,
  sub,
  rows,
  columns,
  initialSort,
  expandable, // (row) => ReactNode | null
  pageSize = 50,
  searchKey,
  empty = "Нет данных",
  onRowClick,
}) {
  const [sort, setSort] = useState(initialSort || null); // { key, dir }
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState(null);
  const [limit, setLimit] = useState(pageSize);

  const filtered = useMemo(() => {
    let r = rows;
    if (q && searchKey) {
      const needle = q.toLowerCase();
      r = r.filter((row) => String(row[searchKey] || "").toLowerCase().includes(needle));
    } else if (q) {
      const needle = q.toLowerCase();
      r = r.filter((row) => Object.values(row).some((v) => String(v ?? "").toLowerCase().includes(needle)));
    }
    if (sort) {
      r = [...r].sort((a, b) => {
        const av = a[sort.key];
        const bv = b[sort.key];
        if (av == null && bv == null) return 0;
        if (av == null) return 1;
        if (bv == null) return -1;
        if (typeof av === "number" && typeof bv === "number") return sort.dir === "asc" ? av - bv : bv - av;
        return sort.dir === "asc" ? String(av).localeCompare(String(bv), "ru") : String(bv).localeCompare(String(av), "ru");
      });
    }
    return r;
  }, [rows, sort, q, searchKey]);

  const visible = filtered.slice(0, limit);

  const toggleSort = (key) =>
    setSort((s) => (!s || s.key !== key ? { key, dir: "desc" } : s.dir === "desc" ? { key, dir: "asc" } : null));

  if (!rows || rows.length === 0) {
    return (
      <div className="table-card">
        <div className="table-head">
          <div>
            <h3 className="title">{title}</h3>
            {sub && <div className="sub">{sub}</div>}
          </div>
        </div>
        <div style={{ padding: "30px", textAlign: "center", color: "var(--muted)" }}>{empty}</div>
      </div>
    );
  }

  return (
    <div className="table-card">
      <header className="table-head">
        <div>
          <h3 className="title">{title}</h3>
          {sub && <div className="sub">{sub}</div>}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            className="table-search"
            placeholder="Поиск…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--muted)" }}>
            {filtered.length} стр.
          </span>
        </div>
      </header>
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              {expandable && <th style={{ width: 28 }}></th>}
              {columns.map((c) => {
                const cls = [c.numeric ? "num" : "", sort && sort.key === c.key ? `sort-${sort.dir}` : ""].filter(Boolean).join(" ");
                return (
                  <th key={c.key} className={cls} onClick={() => toggleSort(c.key)} style={c.width ? { width: c.width } : null}>
                    {c.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => {
              const rowId = row.__id || row.measurement_id || row.operation_id || row.custom_id || row.audit_id || row.change_id || row.comment_id || row.master_task_key || i;
              const reactKey = `${rowId}__${i}`;
              const expanded = openId === reactKey;
              const expandContent = expandable ? expandable(row) : null;
              return (
                <React.Fragment key={reactKey}>
                  <tr
                    className={expanded ? "expanded" : ""}
                    onClick={() => onRowClick && onRowClick(row)}
                    style={onRowClick ? { cursor: "pointer" } : null}
                  >
                    {expandable && (
                      <td onClick={(e) => { e.stopPropagation(); setOpenId(expanded ? null : reactKey); }}>
                        <button className="row-expand-toggle" type="button">{expanded ? "−" : "+"}</button>
                      </td>
                    )}
                    {columns.map((c) => {
                      const v = row[c.key];
                      const cls = [c.numeric ? "num" : "", c.muted ? "muted" : "", c.mono ? "code" : "", c.linkLike ? "id" : ""].filter(Boolean).join(" ");
                      const content = c.render ? c.render(v, row) : v == null ? "—" : String(v);
                      return <td key={c.key} className={cls}>{content}</td>;
                    })}
                  </tr>
                  {expanded && expandContent && (
                    <tr className="expand-row">
                      <td colSpan={columns.length + 1}>{expandContent}</td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {filtered.length > limit && (
        <div style={{ padding: "10px 14px", borderTop: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--paper)" }}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--muted)" }}>
            Показано {visible.length} из {filtered.length}
          </span>
          <button className="icon-btn" onClick={() => setLimit((l) => l + pageSize)}>Показать ещё</button>
        </div>
      )}
    </div>
  );
}

// ---------- Cell helpers ----------
function CellBar({ value, max, format = fmtPct, tone }) {
  const pct = max ? Math.min(1, Math.max(0, value / max)) : value || 0;
  const t = tone || (pct >= 0.9 ? "" : pct >= 0.5 ? "warn" : "bad");
  return (
    <div className="cell-bar">
      <div className="track">
        <div className={`fill ${t}`} style={{ width: `${pct * 100}%` }} />
      </div>
      <span className="v">{format(value, 0)}</span>
    </div>
  );
}

function CellDelta({ value, format = fmtSignedPct }) {
  const tone = value > 0.001 ? "up" : value < -0.001 ? "down" : "flat";
  return <span className={`delta ${tone}`} style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{format(value)}</span>;
}

function CellId({ value, onClick }) {
  return (
    <span className="id" onClick={(e) => { e.stopPropagation(); onClick && onClick(value); }} style={{ fontFamily: "var(--font-mono)", color: "var(--accent-ink)", cursor: "pointer" }}>
      {value}
    </span>
  );
}

// ---------- Tiny helpers ----------
function groupBy(rows, key) {
  const m = new Map();
  for (const r of rows) {
    const k = typeof key === "function" ? key(r) : r[key];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  }
  return m;
}
function sumBy(rows, key) {
  return rows.reduce((s, r) => s + (Number(typeof key === "function" ? key(r) : r[key]) || 0), 0);
}
function median(values) {
  const v = values.filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}
function mean(values) {
  const v = values.filter((x) => x != null && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
function percentile(values, p) {
  const v = values.filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const i = (v.length - 1) * p;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return v[lo] + (v[hi] - v[lo]) * (i - lo);
}
function uniq(arr) { return Array.from(new Set(arr)); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// ---------- Section divider ----------
function Rule({ label, right }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0 4px", margin: "4px 0" }}>
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.16em", color: "var(--muted)", textTransform: "uppercase" }}>{label}</span>
      <span style={{ flex: 1, height: 1, background: "var(--line)" }} />
      {right && <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--muted)" }}>{right}</span>}
    </div>
  );
}

// expose globally
Object.assign(window, {
  fmtInt, fmtNum, fmtPct, fmtSignedPct, fmtSigned, fmtMin,
  AnimatedNumber, Sparkline, Pill, KpiCard, ChartCard,
  DataTable, CellBar, CellDelta, CellId, Rule,
  groupBy, sumBy, median, percentile, uniq, clamp,
});
