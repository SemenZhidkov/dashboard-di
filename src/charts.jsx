// SVG chart primitives for DI dashboard.
// Each chart is a self-contained component, themed with CSS variables.

const { useState: useStateChart, useRef: useRefChart, useEffect: useEffectChart, useMemo: useMemoChart } = React;

const PALETTE = {
  green: "#2f8a5f",
  amber: "#b8881f",
  red: "#b5443d",
  blue: "#2f6e93",
  violet: "#6b5ba7",
  teal: "#1f7a70",
  gray: "#9b958a",
  ink: "#15171a",
  line: "#e0ddd2",
  paper: "#fbfaf6",
};

// ---------- Tooltip ----------
function ChartTooltip({ x, y, children, container }) {
  if (x == null || y == null) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: "translate(-50%, -100%)",
        background: "var(--ink)",
        color: "#fff",
        fontFamily: "var(--font-mono)",
        fontSize: 11,
        padding: "6px 10px",
        borderRadius: 6,
        whiteSpace: "nowrap",
        pointerEvents: "none",
        boxShadow: "0 6px 20px -8px rgba(0,0,0,0.4)",
        marginTop: -6,
        zIndex: 10,
      }}
    >
      {children}
    </div>
  );
}

// ---------- Donut ----------
function DonutChart({ data, total, label, sublabel, size = 180, thickness = 20 }) {
  const sum = total != null ? total : data.reduce((s, d) => s + d.value, 0) || 1;
  const r = size / 2 - thickness / 2;
  const cx = size / 2, cy = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const [hover, setHover] = useStateChart(null);

  return (
    <div style={{ display: "grid", gridTemplateColumns: `${size}px 1fr`, gap: 24, alignItems: "center" }}>
      <div style={{ position: "relative", width: size, height: size }}>
        <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--panel-2)" strokeWidth={thickness} />
          {data.map((d, i) => {
            const len = (d.value / sum) * circ;
            const dash = `${len} ${circ - len}`;
            const dashOffset = -offset;
            offset += len;
            const isHover = hover === i;
            return (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={d.color || PALETTE.green}
                strokeWidth={isHover ? thickness + 2 : thickness}
                strokeDasharray={dash}
                strokeDashoffset={dashOffset}
                style={{
                  transition: "stroke-width 160ms ease, opacity 160ms ease",
                  opacity: hover === null || isHover ? 1 : 0.45,
                  cursor: "pointer",
                }}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            );
          })}
        </svg>
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center" }}>
          <div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.12em", color: "var(--muted)", textTransform: "uppercase" }}>
              {sublabel || "Итого"}
            </div>
            <div style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums", fontSize: 26, fontWeight: 500, color: "var(--ink)", marginTop: 2, letterSpacing: "-0.01em" }}>
              {hover != null ? fmtInt(data[hover].value) : label != null ? label : fmtInt(sum)}
            </div>
            {hover != null && (
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--muted)", marginTop: 4 }}>
                {data[hover].label} · {fmtPct(data[hover].value / sum)}
              </div>
            )}
          </div>
        </div>
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        {data.map((d, i) => (
          <div
            key={i}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            style={{ display: "grid", gridTemplateColumns: "10px 1fr auto auto", gap: 10, alignItems: "center", cursor: "pointer", opacity: hover === null || hover === i ? 1 : 0.5, transition: "opacity 120ms" }}
          >
            <span style={{ width: 10, height: 10, background: d.color || PALETTE.green, borderRadius: 2 }} />
            <span style={{ color: "var(--ink)", fontSize: 13 }}>{d.label}</span>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--muted)" }}>{fmtPct(d.value / sum)}</span>
            <span style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums", fontSize: 13, color: "var(--ink)" }}>{fmtInt(d.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- BarList (horizontal bars with mono label/value) ----------
function BarList({ data, format = fmtInt, color, colorBySign = false, colorGradient = false, maxRows, signed = false }) {
  const rows = maxRows ? data.slice(0, maxRows) : data;
  const max = signed ? Math.max(...rows.map((d) => Math.abs(d.value))) || 1 : Math.max(...rows.map((d) => d.value)) || 1;
  // gray (#9b958a) → green (#2f8a5f) interpolation
  const gradColor = (ratio) => {
    const r = Math.round(155 + (47 - 155) * ratio);
    const g = Math.round(149 + (138 - 149) * ratio);
    const b = Math.round(138 + (95 - 138) * ratio);
    return `rgb(${r},${g},${b})`;
  };
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {rows.map((d, i) => {
        const w = (Math.abs(d.value) / max) * 100;
        const ratio = Math.abs(d.value) / max;
        const c = d.color || (colorGradient ? gradColor(ratio) : colorBySign ? (d.value >= 0 ? PALETTE.green : PALETTE.red) : color || PALETTE.ink);
        if (signed) {
          // signed: center axis
          return (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(120px, 1.4fr) minmax(0, 2fr) minmax(60px, 0.6fr)", gap: 10, alignItems: "center" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--ink)", fontSize: 13 }}>{d.label}</span>
              <div style={{ position: "relative", height: 14, background: "linear-gradient(to right, transparent calc(50% - 0.5px), var(--line) calc(50% - 0.5px), var(--line) calc(50% + 0.5px), transparent calc(50% + 0.5px))" }}>
                <div
                  className="bar-anim"
                  style={{
                    position: "absolute",
                    top: 2, bottom: 2,
                    left: d.value >= 0 ? "50%" : `${50 - w / 2}%`,
                    width: `${w / 2}%`,
                    background: c,
                    borderRadius: 2,
                    animationDelay: `${i * 40}ms`,
                    transformOrigin: d.value >= 0 ? "left" : "right",
                  }}
                />
              </div>
              <span style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums", fontSize: 12, color: "var(--ink-2)", textAlign: "right" }}>{format(d.value)}</span>
            </div>
          );
        }
        return (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(120px, 1.4fr) minmax(0, 2fr) minmax(60px, 0.6fr)", gap: 10, alignItems: "center" }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--ink)", fontSize: 13 }}>{d.label}</span>
            <div style={{ position: "relative", height: 14, background: "var(--panel-2)", borderRadius: 2, overflow: "hidden" }}>
              <div
                className="bar-anim"
                style={{
                  position: "absolute", inset: 0, right: "auto", width: `${w}%`,
                  background: c,
                  borderRadius: 2,
                  animationDelay: `${i * 40}ms`,
                }}
              />
            </div>
            <span style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums", fontSize: 12, color: "var(--ink-2)", textAlign: "right" }}>{format(d.value)}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---------- Stacked bars (closed / remaining / extra) ----------
function StackedBars({ rows, segments, format = fmtInt }) {
  // rows: [{ label, segs: {closed, remaining, extra}, total }]
  const maxTotal = Math.max(...rows.map((r) => segments.reduce((s, seg) => s + (r[seg.key] || 0), 0))) || 1;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="legend" style={{ paddingBottom: 6 }}>
        {segments.map((s) => (
          <span key={s.key} className="item"><span className="sw" style={{ background: s.color }} />{s.label}</span>
        ))}
      </div>
      {rows.map((row, i) => {
        const total = segments.reduce((s, seg) => s + (row[seg.key] || 0), 0);
        return (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(110px, 1.2fr) minmax(0, 3fr) auto", gap: 10, alignItems: "center" }}>
            <span style={{ color: "var(--ink)", fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{row.label}</span>
            <div style={{ display: "flex", height: 18, background: "var(--panel-2)", borderRadius: 3, overflow: "hidden", width: `${(total / maxTotal) * 100}%`, minWidth: 4 }}>
              {segments.map((seg, j) => {
                const v = row[seg.key] || 0;
                const w = total ? (v / total) * 100 : 0;
                return (
                  <div
                    key={seg.key}
                    title={`${seg.label}: ${format(v)}`}
                    className="bar-anim"
                    style={{
                      width: `${w}%`,
                      background: seg.color,
                      animationDelay: `${i * 40 + j * 20}ms`,
                    }}
                  />
                );
              })}
            </div>
            <span style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums", fontSize: 12, color: "var(--ink-2)" }}>{format(total)}</span>
          </div>
        );
      })}
    </div>
  );
}

// ---------- Waterfall ----------
function Waterfall({ steps, height = 260, format = fmtInt }) {
  // steps: [{label, value, type: 'base' | 'positive' | 'negative'}]
  const positives = steps.filter((s) => s.type !== "base").reduce((sum, s) => {
    return sum + (s.type === "positive" ? s.value : -s.value);
  }, 0);
  const startBase = steps.find((s) => s.type === "base")?.value || 0;
  const max = Math.max(...steps.map((s) => s.type === "base" ? s.value : startBase + positives));
  const totalMax = max || 1;
  // For visualization: cumulative from start
  let cum = 0;
  const enriched = steps.map((s, i) => {
    if (s.type === "base" && i === 0) {
      cum = s.value;
      return { ...s, from: 0, to: s.value };
    }
    if (s.type === "base") {
      return { ...s, from: 0, to: s.value };
    }
    const delta = s.type === "positive" ? s.value : -s.value;
    const from = cum;
    cum += delta;
    return { ...s, from: Math.min(from, cum), to: Math.max(from, cum), delta };
  });
  const innerH = height - 60;
  const barW = `calc((100% - ${(steps.length - 1) * 8}px) / ${steps.length})`;

  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${steps.length}, 1fr)`, gap: 8, alignItems: "end", height: innerH }}>
        {enriched.map((s, i) => {
          const bottom = (s.from / totalMax) * innerH;
          const h = ((s.to - s.from) / totalMax) * innerH;
          const color = s.type === "base" ? PALETTE.ink : s.type === "positive" ? PALETTE.green : PALETTE.red;
          return (
            <div key={i} style={{ position: "relative", height: innerH }}>
              <div
                className="bar-anim"
                style={{
                  position: "absolute",
                  bottom,
                  left: 0,
                  right: 0,
                  height: Math.max(2, h),
                  background: color,
                  borderRadius: 4,
                  transformOrigin: "bottom",
                  animationDelay: `${i * 60}ms`,
                  animationName: "barIn",
                }}
              />
              <div style={{ position: "absolute", bottom: bottom + Math.max(2, h) + 4, left: 0, right: 0, textAlign: "center", fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--ink)" }}>
                {s.type === "base" ? format(s.value) : (s.type === "positive" ? "+" : "−") + format(s.value)}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${steps.length}, 1fr)`, gap: 8, marginTop: 10 }}>
        {steps.map((s, i) => (
          <div key={i} style={{ fontSize: 11.5, color: "var(--muted)", textAlign: "center", lineHeight: 1.3 }}>{s.label}</div>
        ))}
      </div>
    </div>
  );
}

// ---------- Heatmap ----------
function Heatmap({ rows, cols, cells, height, format = fmtPct, colorScale = "warm", rowTooltips = {}, colTooltips = {}, diagHeaders = false, crosses = null }) {
  // cells: [{row, col, value}]
  const crossSet = crosses instanceof Set ? crosses : new Set();
  const idx = new Map();
  for (const c of cells) idx.set(`${c.row}|${c.col}`, c);
  const values = cells.map((c) => c.value);
  const max = Math.max(...values) || 1;
  const [hover, setHover] = useStateChart(null);
  const [mousePos, setMousePos] = useStateChart({ x: 0, y: 0 });
  const containerRef = useRefChart(null);
  const cellMinW = diagHeaders && cols.length > 20 ? 20
    : diagHeaders && cols.length > 10 ? 28
    : cols.length > 6 ? 48
    : cols.length > 4 ? 60
    : 72;
  const showCellText = cellMinW >= 30;
  const baseCellH = showCellText ? 32 : 26;
  const cellH = height
    ? Math.max(baseCellH, Math.floor((height - (diagHeaders ? 112 : 58)) / Math.max(1, rows.length)))
    : baseCellH;
  const fillFrame = Boolean(height) || diagHeaders;

  const tone = (v) => {
    const p = max ? v / max : 0;
    if (colorScale === "greenOnly") {
      return `rgba(47, 138, 95, ${0.14 + 0.62 * p})`;
    }
    if (colorScale === "warm") {
      // light → green → amber → red gradient based on value
      if (p < 0.33) return `oklch(0.94 ${0.05 * p / 0.33} 150)`;
      if (p < 0.66) return `oklch(${0.88 - 0.08 * (p - 0.33) / 0.33} 0.1 110)`;
      return `oklch(${0.74 - 0.1 * (p - 0.66) / 0.34} 0.13 40)`;
    }
    if (colorScale === "green") {
      // red (0%) → amber (50%) → green (100%), muted tones
      if (p < 0.5) {
        const t = p * 2;
        return `oklch(${0.72 + 0.12 * t} ${0.10 - 0.01 * t} ${25 + 60 * t})`;
      }
      const t = (p - 0.5) * 2;
      return `oklch(${0.84 - 0.12 * t} ${0.09 + 0.03 * t} ${85 + 65 * t})`;
    }
    return `rgba(47, 138, 95, ${0.08 + 0.6 * p})`;
  };

  const handleMouseMove = (e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const hoverName = hover ? (rowTooltips[hover.row] || colTooltips[hover.col] || null) : null;
  const tooltipText = hover
    ? ([hoverName, hover.value != null ? format(hover.value, 0) : null].filter(Boolean).join(": ") || null)
    : null;

  return (
    <div ref={containerRef} style={{ position: "relative" }} onMouseMove={handleMouseMove}>
      <div style={{ overflow: "auto" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 3, fontFamily: "var(--font-mono)", fontSize: 11, width: fillFrame ? "100%" : undefined, tableLayout: fillFrame ? "fixed" : undefined }}>
          <thead>
            <tr>
              <th style={{ width: 90 }}></th>
              {cols.map((c) => (
                <th key={c} style={{
                  padding: diagHeaders ? 0 : "4px 6px",
                  color: "var(--muted)",
                  fontWeight: 500,
                  textAlign: "left",
                  letterSpacing: "0.04em",
                  whiteSpace: "nowrap",
                  height: diagHeaders ? 80 : "auto",
                  width: cellMinW,
                  position: "relative",
                  verticalAlign: "bottom",
                }}>
                  {diagHeaders ? (
                    <div style={{
                      position: "absolute",
                      bottom: 4,
                      left: "50%",
                      transformOrigin: "left bottom",
                      transform: "rotate(-45deg)",
                      whiteSpace: "nowrap",
                      fontSize: 11,
                    }}>{c}</div>
                  ) : c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r}>
                <th style={{ padding: "4px 8px", color: "var(--ink)", fontWeight: 500, textAlign: "right", whiteSpace: "nowrap", fontSize: 12 }}>{r}</th>
                {cols.map((c) => {
                  const key = `${r}|${c}`;
                  const isCross = crossSet.has(key);
                  const cell = idx.get(key);
                  const v = cell ? cell.value : null;
                  const isHover = hover && hover.row === r && hover.col === c;
                  return (
                    <td
                      key={c}
                      onMouseEnter={() => setHover({ row: r, col: c, value: v })}
                      onMouseLeave={() => setHover(null)}
                      style={{
                        minWidth: cellMinW,
                        height: cellH,
                        background: v == null ? "var(--panel-2)" : tone(v),
                        borderRadius: 4,
                        color: isCross ? "var(--muted)" : (v != null && v / max > 0.55 ? "#fff" : "var(--ink)"),
                        textAlign: "center",
                        padding: showCellText ? "0 6px" : 0,
                        cursor: v != null ? "pointer" : "default",
                        outline: isHover ? "2px solid var(--ink)" : "none",
                        transition: "outline 100ms",
                      }}
                    >
                      {isCross
                        ? <span style={{ opacity: 0.35, fontSize: 12, lineHeight: 1 }}>×</span>
                        : (showCellText ? (v == null ? "—" : format(v, 0)) : null)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="legend" style={{ marginTop: 12 }}>
          <span className="item"><span className="sw" style={{ background: tone(max * 0.1) }} />низкий</span>
          <span className="item"><span className="sw" style={{ background: tone(max * 0.5) }} />средний</span>
          <span className="item"><span className="sw" style={{ background: tone(max) }} />высокий</span>
        </div>
      </div>
      {tooltipText && (
        <div style={{
          position: "absolute",
          left: mousePos.x,
          top: mousePos.y,
          transform: "translate(-50%, calc(-100% - 10px))",
          background: "var(--ink)",
          color: "#fff",
          fontFamily: "var(--font-mono)",
          fontSize: 11,
          padding: "5px 10px",
          borderRadius: 5,
          pointerEvents: "none",
          whiteSpace: "nowrap",
          zIndex: 20,
          boxShadow: "0 4px 16px -4px rgba(0,0,0,0.35)",
        }}>
          {tooltipText}
        </div>
      )}
    </div>
  );
}

// ---------- Scatter (norm × fact median) ----------
function Scatter({ points, xLabel, yLabel, height = 280, format = fmtNum }) {
  // points: [{x, y, label, size}]
  const ref = useRefChart(null);
  const [box, setBox] = useStateChart({ w: 600, h: height });
  const [hover, setHover] = useStateChart(null);

  useEffectChart(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => {
      const b = entries[0].contentRect;
      setBox({ w: b.width, h: height });
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [height]);

  const xs = points.map((p) => p.x).filter((v) => v != null);
  const ys = points.map((p) => p.y).filter((v) => v != null);
  const xMin = 0, xMax = Math.max(...xs) * 1.1 || 1;
  const yMin = 0, yMax = Math.max(...ys) * 1.1 || 1;
  const padL = 44, padR = 12, padT = 12, padB = 30;
  const W = box.w, H = box.h;
  const plotW = Math.max(20, W - padL - padR);
  const plotH = Math.max(20, H - padT - padB);
  const sx = (x) => padL + ((x - xMin) / (xMax - xMin)) * plotW;
  const sy = (y) => padT + plotH - ((y - yMin) / (yMax - yMin)) * plotH;

  // diagonal y=x reference (norm == fact ideal)
  const diagMax = Math.min(xMax, yMax);
  // grid ticks
  const xTicks = niceTicks(xMin, xMax, 4);
  const yTicks = niceTicks(yMin, yMax, 4);

  return (
    <div ref={ref} style={{ width: "100%", position: "relative" }}>
      <svg width={W} height={H}>
        {/* grid */}
        {xTicks.map((t, i) => (
          <g key={`x${i}`}>
            <line x1={sx(t)} x2={sx(t)} y1={padT} y2={padT + plotH} stroke="var(--line)" strokeDasharray="2 4" />
            <text x={sx(t)} y={padT + plotH + 16} fontSize="10" fontFamily="var(--font-mono)" fill="var(--muted)" textAnchor="middle">{format(t, 0)}</text>
          </g>
        ))}
        {yTicks.map((t, i) => (
          <g key={`y${i}`}>
            <line x1={padL} x2={padL + plotW} y1={sy(t)} y2={sy(t)} stroke="var(--line)" strokeDasharray="2 4" />
            <text x={padL - 8} y={sy(t) + 3} fontSize="10" fontFamily="var(--font-mono)" fill="var(--muted)" textAnchor="end">{format(t, 0)}</text>
          </g>
        ))}
        {/* diagonal */}
        <line x1={sx(0)} y1={sy(0)} x2={sx(diagMax)} y2={sy(diagMax)} stroke="var(--ink)" strokeWidth="1" strokeDasharray="3 3" opacity="0.4" />
        <text x={sx(diagMax) - 8} y={sy(diagMax) - 6} fontSize="10" fontFamily="var(--font-mono)" fill="var(--muted)" textAnchor="end">факт = норматив</text>
        {/* axis label */}
        <text x={padL + plotW / 2} y={H - 4} fontSize="10" fontFamily="var(--font-mono)" fill="var(--muted)" textAnchor="middle">{xLabel}</text>
        <text x={12} y={padT + plotH / 2} fontSize="10" fontFamily="var(--font-mono)" fill="var(--muted)" textAnchor="middle" transform={`rotate(-90, 12, ${padT + plotH / 2})`}>{yLabel}</text>

        {/* points */}
        {points.map((p, i) => {
          if (p.x == null || p.y == null) return null;
          const isH = hover === i;
          const overrun = p.y > p.x * 1.1;
          const undershoot = p.y < p.x * 0.85;
          const color = overrun ? PALETTE.red : undershoot ? PALETTE.amber : PALETTE.green;
          const radius = Math.min(12, Math.max(3, Math.sqrt((p.size || 6) * 1.4)));
          return (
            <g key={i}>
              <circle
                cx={sx(p.x)}
                cy={sy(p.y)}
                r={isH ? radius + 2 : radius}
                fill={color}
                fillOpacity={isH ? 0.9 : 0.6}
                stroke={color}
                strokeWidth={1}
                style={{ cursor: "pointer", transition: "r 120ms" }}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>
      {hover != null && points[hover] && (
        <ChartTooltip x={sx(points[hover].x)} y={sy(points[hover].y)}>
          <div>{points[hover].label}</div>
          <div style={{ opacity: 0.7, marginTop: 2 }}>
            норм: {format(points[hover].x, 0)} · факт: {format(points[hover].y, 0)} · n={points[hover].size}
          </div>
        </ChartTooltip>
      )}
    </div>
  );
}

function niceTicks(min, max, count) {
  const range = max - min;
  if (range === 0) return [min];
  const step0 = range / count;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = norm < 1.5 ? 1 * mag : norm < 3 ? 2 * mag : norm < 7 ? 5 * mag : 10 * mag;
  const start = Math.ceil(min / step) * step;
  const out = [];
  for (let v = start; v <= max + 1e-9; v += step) out.push(round1(v));
  return out;
}
function round1(x) { return Math.round(x * 100) / 100; }

// ---------- Boxplot ----------
function Boxplot({ items, height = 280, format = fmtNum }) {
  // items: [{label, durations, norm}]
  const allValues = items.flatMap((i) => i.durations || []);
  const max = Math.max(...allValues, ...items.map((i) => i.norm || 0)) * 1.1 || 1;
  const min = 0;
  const ref = useRefChart(null);
  const [box, setBox] = useStateChart({ w: 600, h: height });
  useEffectChart(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((entries) => setBox({ w: entries[0].contentRect.width, h: height }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [height]);
  const padL = 30, padR = 12, padT = 14, padB = 56;
  const W = box.w, H = box.h;
  const plotW = Math.max(20, W - padL - padR);
  const plotH = Math.max(20, H - padT - padB);
  const yScale = (v) => padT + plotH - ((v - min) / (max - min)) * plotH;
  const slot = plotW / items.length;
  const boxW = Math.min(30, slot * 0.55);
  const yTicks = niceTicks(min, max, 4);

  const [hover, setHover] = useStateChart(null);

  return (
    <div ref={ref} style={{ width: "100%", position: "relative" }}>
      <svg width={W} height={H}>
        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={padL + plotW} y1={yScale(t)} y2={yScale(t)} stroke="var(--line)" strokeDasharray="2 4" />
            <text x={padL - 6} y={yScale(t) + 3} fontSize="10" fontFamily="var(--font-mono)" fill="var(--muted)" textAnchor="end">{format(t, 0)}</text>
          </g>
        ))}
        {items.map((it, i) => {
          const d = (it.durations || []).slice().sort((a, b) => a - b);
          if (!d.length) return null;
          const q1 = percentile(d, 0.25);
          const q3 = percentile(d, 0.75);
          const meanVal = it.mean != null ? it.mean : mean(d);
          const lo = d[0], hi = d[d.length - 1];
          const cx = padL + slot * (i + 0.5);
          const isH = hover === i;
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} style={{ cursor: "pointer" }}>
              <line x1={cx} x2={cx} y1={yScale(lo)} y2={yScale(hi)} stroke="var(--muted)" />
              <rect x={cx - boxW / 2} y={yScale(q3)} width={boxW} height={yScale(q1) - yScale(q3)} fill={isH ? PALETTE.green : "rgba(47,138,95,0.18)"} stroke={PALETTE.green} strokeWidth="1" rx="2" />
              <line x1={cx - boxW / 2} x2={cx + boxW / 2} y1={yScale(meanVal)} y2={yScale(meanVal)} stroke={PALETTE.ink} strokeWidth="2" />
              {it.norm != null && (
                <line x1={cx - boxW / 2 - 4} x2={cx + boxW / 2 + 4} y1={yScale(it.norm)} y2={yScale(it.norm)} stroke={PALETTE.amber} strokeWidth="1.5" strokeDasharray="3 2" />
              )}
              <text x={cx} y={H - 28} fontSize="10" fontFamily="var(--font-mono)" fill="var(--muted)" textAnchor="middle" transform={`rotate(-25, ${cx}, ${H - 28})`}>{it.label}</text>
            </g>
          );
        })}
      </svg>
      {hover != null && items[hover] && (
        <ChartTooltip x={padL + slot * (hover + 0.5)} y={yScale(items[hover].mean ?? mean(items[hover].durations || []))}>
          <div>{items[hover].label}</div>
          <div style={{ opacity: 0.7, marginTop: 2 }}>
            ср: {format(items[hover].mean ?? mean(items[hover].durations || []))} · норм: {format(items[hover].norm || 0)}
          </div>
        </ChartTooltip>
      )}
      <div className="legend" style={{ marginTop: 8 }}>
        <span className="item"><span className="sw" style={{ background: PALETTE.green, opacity: 0.4 }} />IQR</span>
        <span className="item"><span className="sw" style={{ background: PALETTE.ink }} />среднее</span>
        <span className="item"><span className="sw" style={{ background: PALETTE.amber }} />норматив</span>
      </div>
    </div>
  );
}

// ---------- Sankey (canonical DI-group → where auditor placed it) ----------
function Sankey({ items, height = 320, labelMap = {}, limit = 8 }) {
  function nodeTitle(key) {
    const title = labelMap[key] || key;
    return /^DI-\d+/.test(key) && title !== key ? `${key} · ${title}` : title;
  }

  function wrapLabel(str, limit = 42) {
    const words = String(str || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    for (const word of words) {
      if (!line) {
        line = word;
      } else if (`${line} ${word}`.length <= limit) {
        line = `${line} ${word}`;
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  // left = matched_operation_id (canonical place — "где должна быть")
  // right = parent_operation_id (where auditor placed it — "где добавили")
  const left = useMemoChart(() => {
    const m = new Map();
    for (const it of items) {
      const key = it.matched_operation_id || "Без совпадения";
      m.set(key, (m.get(key) || 0) + 1);
    }
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit);
  }, [items, limit]);
  const right = useMemoChart(() => {
    const m = new Map();
    for (const it of items) {
      const key = it.parent_operation_id || "Без группы";
      m.set(key, (m.get(key) || 0) + 1);
    }
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit);
  }, [items, limit]);
  const flows = useMemoChart(() => {
    const out = [];
    for (const it of items) {
      const l = it.matched_operation_id || "Без совпадения";
      const r = it.parent_operation_id || "Без группы";
      if (!left.find(([k]) => k === l) || !right.find(([k]) => k === r)) continue;
      out.push([l, r, it.match_status]);
    }
    return out;
  }, [items, left, right]);

  const ref = useRefChart(null);
  const [W, setW] = useStateChart(600);
  useEffectChart(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(e[0].contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const H = height;
  const padX = 16, nodeW = 8;
  const labelW = Math.max(140, Math.min(360, W * 0.31, (W - 120) / 2));
  const leftTotal = left.reduce((s, [, v]) => s + v, 0);
  const rightTotal = right.reduce((s, [, v]) => s + v, 0);
  const gap = 4;
  const topPad = 22;
  const leftHeights = left.map(([, v]) => (v / leftTotal) * (H - topPad - 10 - (left.length - 1) * gap));
  const rightHeights = right.map(([, v]) => (v / rightTotal) * (H - topPad - 10 - (right.length - 1) * gap));
  let cum = topPad;
  const leftPos = left.map(([k], i) => {
    const y = cum;
    cum += leftHeights[i] + gap;
    return { key: k, y, h: leftHeights[i] };
  });
  cum = topPad;
  const rightPos = right.map(([k], i) => {
    const y = cum;
    cum += rightHeights[i] + gap;
    return { key: k, y, h: rightHeights[i] };
  });

  const flowAgg = new Map();
  for (const [l, r, s] of flows) {
    const key = `${l}|||${r}|||${s}`;
    flowAgg.set(key, (flowAgg.get(key) || 0) + 1);
  }
  const sortedFlows = Array.from(flowAgg.entries()).map(([k, v]) => {
    const [l, r, s] = k.split("|||");
    return { l, r, status: s, count: v };
  });

  const leftOffset = Object.fromEntries(left.map(([k]) => [k, 0]));
  const rightOffset = Object.fromEntries(right.map(([k]) => [k, 0]));

  const leftNodeX = padX + labelW;
  const rightNodeX = W - padX - labelW - nodeW;
  const xL = leftNodeX + nodeW;
  const xR = rightNodeX;
  const flowStrokeFor = (s) => s === "Надёжное" ? PALETTE.green : s === "Условное" ? "#6fad88" : "#b7d9c5";

  const [hover, setHover] = useStateChart(null);

  return (
    <div ref={ref} style={{ width: "100%", height }}>
      <svg width={W} height={H}>
        {/* column headers */}
        <text x={padX} y={14} fontFamily="var(--font-mono)" fontSize="10" fill="var(--muted)">Соответствует DI-группе</text>
        <text x={W - padX} y={14} fontFamily="var(--font-mono)" fontSize="10" fill="var(--muted)" textAnchor="end">Добавлено в группу</text>
        {/* flows */}
        {sortedFlows.map((f, i) => {
          const lp = leftPos.find((p) => p.key === f.l);
          const rp = rightPos.find((p) => p.key === f.r);
          if (!lp || !rp) return null;
          const w = (f.count / Math.max(leftTotal, rightTotal)) * (H - topPad - 10);
          const lY = lp.y + leftOffset[f.l] + w / 2;
          const rY = rp.y + rightOffset[f.r] + w / 2;
          leftOffset[f.l] += w;
          rightOffset[f.r] += w;
          const path = `M${xL},${lY} C${(xL + xR) / 2},${lY} ${(xL + xR) / 2},${rY} ${xR},${rY}`;
          const c = flowStrokeFor(f.status);
          const isH = hover === i;
          const lTitle = nodeTitle(f.l);
          const rTitle = nodeTitle(f.r);
          return (
            <path
              key={i}
              d={path}
              fill="none"
              stroke={c}
              strokeWidth={Math.max(1, w)}
              strokeOpacity={isH ? 0.65 : 0.22}
              style={{ cursor: "pointer", transition: "stroke-opacity 120ms" }}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <title>{`${lTitle} → ${rTitle}: ${f.count} шт (${f.status})`}</title>
            </path>
          );
        })}
        {/* left nodes (canonical) */}
        {leftPos.map((p, i) => {
          const fullTitle = nodeTitle(p.key);
          const lines = wrapLabel(fullTitle);
          const y = p.y + Math.max(2, p.h) / 2 - (lines.length - 1) * 6;
          return (
            <g key={`l${i}`}>
              <rect x={leftNodeX} y={p.y} width={nodeW} height={Math.max(2, p.h)} fill="#1f6f4a" rx="2" />
              <text x={padX} y={y} fontFamily="var(--font-mono)" fontSize="10" fill="var(--ink)">
                {lines.map((line, lineIndex) => (
                  <tspan key={lineIndex} x={padX} dy={lineIndex === 0 ? 0 : 12}>{line}</tspan>
                ))}
                <title>{fullTitle}</title>
              </text>
              <text x={padX} y={y + lines.length * 12 + 4} fontFamily="var(--font-mono)" fontSize="10" fill="var(--muted)">{left.find(([k]) => k === p.key)[1]} шт</text>
            </g>
          );
        })}
        {/* right nodes (where placed) */}
        {rightPos.map((p, i) => {
          const fullTitle = nodeTitle(p.key);
          const lines = wrapLabel(fullTitle);
          const y = p.y + Math.max(2, p.h) / 2 - (lines.length - 1) * 6;
          const isCustomGrp = p.key.startsWith("CUSTOM-GRP");
          return (
            <g key={`r${i}`}>
              <rect x={rightNodeX} y={p.y} width={nodeW} height={Math.max(2, p.h)} fill={isCustomGrp ? "#8dc8a4" : "#1f6f4a"} rx="2" />
              <text x={W - padX} y={y} fontFamily="var(--font-mono)" fontSize="10" fill={isCustomGrp ? "#2f8a5f" : "var(--ink)"} textAnchor="end">
                {lines.map((line, lineIndex) => (
                  <tspan key={lineIndex} x={W - padX} dy={lineIndex === 0 ? 0 : 12}>{line}</tspan>
                ))}
                <title>{fullTitle}</title>
              </text>
              <text x={W - padX} y={y + lines.length * 12 + 4} fontFamily="var(--font-mono)" fontSize="10" fill="var(--muted)" textAnchor="end">{right.find(([k]) => k === p.key)[1]} шт</text>
            </g>
          );
        })}
      </svg>
      <div className="legend" style={{ marginTop: 8 }}>
        <span className="item"><span className="sw" style={{ background: PALETTE.green }} />надёжное (≥0.7)</span>
        <span className="item"><span className="sw" style={{ background: "#6fad88" }} />условное (0.4–0.7)</span>
        <span className="item"><span className="sw" style={{ background: "#b7d9c5" }} />нет совпадения</span>
        <span className="item"><span className="sw" style={{ background: "#8dc8a4" }} />кастомная группа</span>
      </div>
    </div>
  );
}

Object.assign(window, {
  PALETTE, DonutChart, BarList, StackedBars, Waterfall, Heatmap, Scatter, Boxplot, Sankey,
});
