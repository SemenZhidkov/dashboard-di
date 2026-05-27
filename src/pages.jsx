// Pages 1–4: Overview, Plan, Time, Adjustment

const { useState: useStateP, useMemo: useMemoP } = React;

// ---------- shared helpers ----------
function applyFilters(rows, filters, fieldMap = {}) {
  return rows.filter((row) => {
    for (const [key, vals] of Object.entries(filters)) {
      if (!vals || !vals.length) continue;
      const fields = fieldMap[key];
      if (!fields) continue;
      const has = fields.some((f) => vals.includes(row[f]));
      if (!has) return false;
    }
    return true;
  });
}

function getFilteredAll(filters) {
  const D = window.MOCK_DATA;
  const planMap = {
    credit_goal_label: ["credit_goal_label"],
    stage: ["stage"],
    operation_id: ["operation_id"],
    process_block: ["process_block"],
  };
  const factMap = {
    ...planMap,
    auditor: ["auditor"],
    employee: ["employee"],
    quality_flag: ["quality_flag"],
    clean_measurement_flag: ["clean_measurement_flag"],
  };
  const customMap = {
    credit_goal_label: ["parent_credit_goal_label", "matched_credit_goal_label"],
    stage: ["parent_stage", "matched_stage"],
    operation_id: ["parent_operation_id", "matched_operation_id"],
    auditor: ["auditor"],
    employee: ["employee"],
    custom_type: ["custom_type"],
  };
  return {
    planGroup: applyFilters(D.plan_group, filters, planMap),
    factMeasurement: applyFilters(D.fact_measurement, filters, factMap),
    customAction: applyFilters(D.custom_action, filters, customMap),
    customMatches: applyFilters(D.custom_matches, filters, customMap),
    auditEvent: applyFilters(D.audit_event, filters, planMap),
    adjustedChanges: applyFilters(D.adjusted_plan_changes, filters, planMap),
    remainingSlot: applyFilters(D.remaining_slot, filters, planMap),
    comments: applyFilters(D.comments, filters, factMap),
  };
}

// ---------- metric calc ----------
function calcMetrics(filtered) {
  const D = window.MOCK_DATA;
  const plan = filtered.planGroup;
  const facts = filtered.factMeasurement;
  const clean = facts.filter((r) => r.clean_measurement_flag === "Да");
  const plannedSlots = sumBy(plan, "planned_slots");
  const coveredSlots = sumBy(plan, "covered_slots");
  const remainingSlots = sumBy(plan, "remaining_slots");
  const extraFact = sumBy(plan, "extra_fact_count");
  const factDurationRaw = sumBy(facts, "duration_min");
  const normDurationRaw = sumBy(facts, "group_norm_minutes");
  const cleanFactRaw = sumBy(clean, "duration_min");
  const cleanNormRaw = sumBy(clean, "group_norm_minutes");
  const planFactSummary = D.plan_fact_summary || [];
  const observedClean = planFactSummary.find((r) => r.analysis_slice === "clean_comparable");
  const observedAll = planFactSummary.find((r) => r.analysis_slice === "all_comparable");
  const factDuration = observedClean ? observedClean.fact_minutes : factDurationRaw;
  const normDuration = observedClean ? observedClean.observed_norm_minutes : normDurationRaw;
  const cleanFact = observedClean ? observedClean.fact_minutes : cleanFactRaw;
  const cleanNorm = observedClean ? observedClean.observed_norm_minutes : cleanNormRaw;
  const customUnmatched = filtered.customMatches.filter((r) => r.match_status === "Не сопоставлено").length;
  const criticalAudit = filtered.auditEvent.filter((r) => r.severity === "Критично").length;
  return {
    plannedSlots, coveredSlots, remainingSlots, extraFact,
    completion: plannedSlots ? coveredSlots / plannedSlots : 0,
    factDuration, normDuration,
    timeDelta: factDuration - normDuration,
    timeDeltaPct: observedClean?.observed_ratio != null ? observedClean.observed_ratio - 1 : normDuration ? factDuration / normDuration - 1 : 0,
    cleanTimeDelta: cleanFact - cleanNorm,
    cleanTimeDeltaPct: observedClean?.observed_ratio != null ? observedClean.observed_ratio - 1 : cleanNorm ? cleanFact / cleanNorm - 1 : 0,
    observedAllRatio: observedAll?.observed_ratio ?? null,
    cleanMeasurements: observedClean?.measurements || clean.length,
    cleanRatio: facts.length ? clean.length / facts.length : 0,
    customTotal: filtered.customAction.length,
    customUnmatched,
    criticalAudit,
    requiredRemeasure: filtered.adjustedChanges.filter((r) => r.change_type === "Повторить замер").length,
    adjustedMethodology: plannedSlots + customUnmatched + 12,
    adjustedSoft: plannedSlots + extraFact,
  };
}

// ---------- 1. OVERVIEW ----------
function OverviewPage({ filtered, openDrill }) {
  const m = calcMetrics(filtered);
  const sp = window.MOCK_DATA.sparklines;
  const D = window.MOCK_DATA;

  const coverageRows = useMemoP(() => coverageHeatmap(filtered), [filtered]);
  const topCoverage = useMemoP(() => topCoverageOps(filtered), [filtered]);

  return (
    <div className="page-enter" style={{ display: "grid", gap: 16 }}>
      {/* KPI strip */}
      <div className="grid kpi-strip">
        <KpiCard index={0} eyebrow="Выполнение плана" value={m.completion} format={fmtPct} delta={0.034}
          hint={`${fmtInt(m.coveredSlots)} из ${fmtInt(m.plannedSlots)} слотов`}
          hintMono="closed/total"
          spark={sp.fact_completion} sparkColor="var(--green)" />
        <KpiCard index={1} eyebrow="Факт vs норматив" value={m.timeDeltaPct} format={fmtSignedPct}
          delta={-0.018} deltaTone={m.timeDeltaPct > 0.1 ? "down" : "up"}
          hint={`${fmtSigned(Math.round(m.timeDelta))} мин · без ${fmtInt(D.kpi_summary.overview.visual_outlier_count || 0)} выбросов`} hintMono="суммарно"
          spark={sp.time_delta_pct} sparkColor="var(--green)" />
        <KpiCard index={2} eyebrow="Остаток" value={m.remainingSlots} format={fmtInt}
          delta={-0.08}
          hint="Незакрытые плановые слоты" hintMono="к дозамеру"
          spark={sp.remaining_slots} sparkColor="var(--ink)" />
        <KpiCard index={3} eyebrow="Задачи добавленные проверяющими" value={m.customTotal} format={fmtInt}
          delta={0.05}
          hint={`${fmtInt(m.customUnmatched)} к разбору`} hintMono="всего"
          spark={sp.custom_unmatched} sparkColor="var(--violet)" />
      </div>

      <Rule label="Структура выполнения" right="01 / 03" />

      <div className="grid cols-2">
        <ChartCard title="Закрыто / Осталось" sub="Слоты, итог по выборке">
          <div style={{ paddingTop: 8 }}>
            <DonutChart
              data={[
                { label: "Закрыто", value: m.coveredSlots, color: PALETTE.green },
                { label: "Остаток", value: m.remainingSlots, color: PALETTE.red },
              ]}
              label={fmtInt(m.plannedSlots)}
              sublabel="План, слотов"
            />
          </div>
        </ChartCard>

        <ChartCard title="Факт vs норматив по времени" sub="Нормированное сравнение · план = 100%">
          <PlanFactCompare planPct={100} factPct={Math.round((1 + m.timeDeltaPct) * 1000) / 10} />
        </ChartCard>
      </div>

      <Rule label="Покрытие" right="02 / 03" />

      <div className="grid cols-2">
        <ChartCard title="Этап × цель кредита" sub="% выполнения плана" className="overview-coverage-heatmap">
          <Heatmap rows={coverageRows.rows} cols={coverageRows.cols} cells={coverageRows.cells} format={fmtPct} colorScale="greenOnly" height={320} />
        </ChartCard>

        <DataTable
          title="Top-10 DI по покрытию"
          sub="группы с максимальным выполнением"
          rows={topCoverage.slice(0, 10)}
          initialSort={{ key: "completion_ratio", dir: "desc" }}
          searchKey="operation_title"
          onRowClick={(r) => openDrill(r.operation_id)}
          columns={[
            { key: "operation_id", label: "DI", linkLike: true, render: (v) => <CellId value={v} onClick={openDrill} />, width: 70 },
            { key: "operation_title", label: "Операция" },
            { key: "stage", label: "Этап", render: (v) => <span style={{ color: "var(--muted)" }}>{v}</span> },
            { key: "planned_slots", label: "План", numeric: true },
            { key: "covered_slots", label: "Закрыто", numeric: true },
            { key: "completion_ratio", label: "Покрытие", numeric: true, render: (v) => <CellBar value={v} max={1} format={fmtPct} tone="good" /> },
          ]}
        />
      </div>

      <Rule label="Команда и тренды" right="03 / 03" />

      <div className="grid cols-2">
        <ChartCard title="Активность по проверяющим" sub="Замеры за период">
          <BarList
            data={
              Array.from(groupBy(filtered.factMeasurement, "auditor").entries())
                .map(([label, rows]) => ({ label, value: rows.length }))
                .sort((a, b) => b.value - a.value)
                .slice(0, 8)
            }
            colorGradient
          />
        </ChartCard>
        <ChartCard title="Цели кредита: распределение" sub="Слоты плана · Закрыто / Осталось">
          <StackedBars
            rows={
              Array.from(groupBy(filtered.planGroup, "credit_goal_label").entries())
                .map(([label, rows]) => ({
                  label,
                  closed: sumBy(rows, "covered_slots"),
                  remaining: sumBy(rows, "remaining_slots"),
                }))
                .sort((a, b) => (b.closed + b.remaining) - (a.closed + a.remaining))
            }
            segments={[
              { key: "closed", label: "Закрыто", color: PALETTE.green },
              { key: "remaining", label: "Остаток", color: PALETTE.red },
            ]}
          />
        </ChartCard>
      </div>

    </div>
  );
}

// ---------- helpers for overview ----------
function PlanFactCompare({ planPct, factPct }) {
  const excess = factPct - planPct;
  const maxVal = Math.max(planPct, factPct);
  const bars = [
    { label: "Норматив", value: planPct, color: "#94c9a9" },
    { label: "Факт", value: factPct, color: PALETTE.green },
  ];
  return (
    <div style={{ display: "grid", gap: 16, paddingTop: 8 }}>
      {bars.map((bar, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "80px 1fr 56px", gap: 10, alignItems: "center" }}>
          <span style={{ fontSize: 13, color: "var(--ink)" }}>{bar.label}</span>
          <div style={{ position: "relative", height: 20, background: "var(--panel-2)", borderRadius: 3, overflow: "hidden" }}>
            <div
              className="bar-anim"
              style={{
                position: "absolute", inset: 0, right: "auto",
                width: `${(bar.value / maxVal) * 100}%`,
                background: bar.color,
                borderRadius: 3,
                animationDelay: `${i * 80}ms`,
              }}
            />
          </div>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--ink-2)", textAlign: "right" }}>
            {bar.value.toFixed(1)}%
          </span>
        </div>
      ))}
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#1f6f4a" }}>
        {excess > 0 ? "+" : ""}{excess.toFixed(1)}% к нормативу
      </div>
    </div>
  );
}

function topCoverageOps(filtered) {
  const groups = groupBy(filtered.planGroup, "operation_id");
  const rows = [];
  for (const [opId, planRows] of groups) {
    const first = planRows[0];
    const planned = sumBy(planRows, "planned_slots");
    const covered = sumBy(planRows, "covered_slots");
    const remaining = sumBy(planRows, "remaining_slots");
    rows.push({
      operation_id: opId,
      operation_title: first.operation_title,
      stage: first.stage,
      credit_goal_label: first.credit_goal_label,
      planned_slots: planned,
      covered_slots: covered,
      remaining_slots: remaining,
      completion_ratio: planned ? covered / planned : 0,
    });
  }
  return rows.sort((a, b) => b.completion_ratio - a.completion_ratio);
}

// ---------- 2. PLAN ----------
function PlanPage({ filtered, openDrill }) {
  const m = calcMetrics(filtered);
  const goalRows = useMemoP(() => dimensionRows(filtered, "credit_goal_label"), [filtered]);
  const stageRows = useMemoP(() => dimensionRows(filtered, "stage"), [filtered]);
  const coverage = useMemoP(() => detailedCoverageHeatmap(filtered), [filtered]);
  const stageCoverage = useMemoP(() => stageCoverageHeatmap(filtered), [filtered]);
  const opRows = useMemoP(() => operationPlanRows(filtered), [filtered]);

  return (
    <div className="page-enter" style={{ display: "grid", gap: 16 }}>
      <div className="grid kpi-strip">
        <KpiCard index={0} eyebrow="План, слотов" value={m.plannedSlots} format={fmtInt} hint="Целевой план после исключений" hintMono="adjusted" />
        <KpiCard index={1} eyebrow="Закрыто" value={m.coveredSlots} format={fmtInt} hint={fmtPct(m.completion) + " от плана"} hintMono="covered" />
        <KpiCard index={2} eyebrow="Остаток" value={m.remainingSlots} format={fmtInt} hint="К дозамеру" hintMono="remaining" />
        <KpiCard index={3} eyebrow="DI-групп активно" value={uniq(filtered.planGroup.map((r) => r.operation_id)).length} format={fmtInt} hint="С плановыми слотами" hintMono="operations" />
      </div>

      <Rule label="Распределение плана" />
      <div className="grid cols-2">
        <ChartCard title="По целям кредита" sub="закрыто / остаток">
          <StackedBars rows={goalRows} segments={planSegments()} />
        </ChartCard>
        <ChartCard title="По этапам" sub="закрыто / остаток">
          <StackedBars rows={stageRows} segments={planSegments()} />
        </ChartCard>
      </div>

      <Rule label="Покрытие" />
      <ChartCard title="Цель кредита × DI-группы: % выполнения" sub="Столбцы — коды групп · наведите мышью чтобы увидеть название">
        <Heatmap rows={coverage.rows} cols={coverage.cols} cells={coverage.cells} colTooltips={coverage.colTitles} diagHeaders format={fmtPct} colorScale="green" />
      </ChartCard>
      <ChartCard title="Этап × DI-группы: % выполнения" sub="Столбцы отсортированы по основному этапу группы · × — группа не относится к этапу">
        <Heatmap rows={stageCoverage.rows} cols={stageCoverage.cols} cells={stageCoverage.cells} colTooltips={stageCoverage.colTitles} crosses={stageCoverage.crosses} diagHeaders format={fmtPct} colorScale="green" />
      </ChartCard>

      <Rule label="План-факт по операциям" />
      <DataTable
        title="План-факт"
        sub={`${opRows.length} групп с активным планом`}
        rows={opRows}
        searchKey="operation_title"
        initialSort={{ key: "completion_ratio", dir: "asc" }}
        expandable={(row) => (
          <div className="expand-content">
            <div className="col"><div className="lbl">DI · группа</div><div className="val">{row.operation_id}</div><p>{row.operation_title}</p></div>
            <div className="col"><div className="lbl">Этап / Цель</div><div className="val">{row.stage}</div><p>{row.credit_goal_label}</p></div>
            <div className="col"><div className="lbl">Чистое покрытие</div><div className="val">{fmtPct(row.cleanCoverage)}</div><p>{fmtInt(row.cleanMeasurements)} чистых замеров</p></div>
            <div className="col"><div className="lbl">Custom · комментарии</div><div className="val">{row.custom_count} / {row.comments_count}</div><p>см. drill-down</p></div>
          </div>
        )}
        columns={[
          { key: "operation_id", label: "DI", linkLike: true, render: (v) => <CellId value={v} onClick={openDrill} />, width: 70 },
          { key: "operation_title", label: "Группа" },
          { key: "stage", label: "Этап" },
          { key: "credit_goal_label", label: "Цель" },
          { key: "planned_slots", label: "План", numeric: true },
          { key: "covered_slots", label: "Закрыто", numeric: true },
          { key: "remaining_slots", label: "Остаток", numeric: true, render: (v) => <span style={{ color: v > 0 ? "var(--red)" : "var(--muted)", fontFamily: "var(--font-mono)" }}>{fmtInt(v)}</span> },
          { key: "completion_ratio", label: "Выполнение", numeric: true, render: (v) => <CellBar value={v} max={1} format={fmtPct} /> },
          { key: "status", label: "Статус", render: (v) => <Pill tone={v === "Закрыто" ? "good" : v === "Не закрыто" ? "bad" : "warn"}>{v}</Pill> },
        ]}
      />
    </div>
  );
}

function planSegments() {
  return [
    { key: "closed", label: "Закрыто", color: PALETTE.green },
    { key: "remaining", label: "Остаток", color: PALETTE.red },
  ];
}

function dimensionRows(filtered, field) {
  const m = groupBy(filtered.planGroup, field);
  return Array.from(m.entries()).map(([label, rows]) => {
    const cleanFacts = filtered.factMeasurement.filter((r) => r[field] === label && r.clean_measurement_flag === "Да");
    const planned = sumBy(rows, "planned_slots");
    return {
      label,
      closed: sumBy(rows, "covered_slots"),
      remaining: sumBy(rows, "remaining_slots"),
      cleanCoverage: planned ? cleanFacts.length / planned : 0,
    };
  }).sort((a, b) => (b.closed + b.remaining) - (a.closed + a.remaining));
}

function coverageHeatmap(filtered) {
  const rows = uniq(filtered.planGroup.map((r) => r.credit_goal_label));
  const cols = uniq(filtered.planGroup.map((r) => r.stage));
  const cells = [];
  for (const r of rows) {
    for (const c of cols) {
      const rs = filtered.planGroup.filter((x) => x.credit_goal_label === r && x.stage === c);
      const planned = sumBy(rs, "planned_slots");
      const covered = sumBy(rs, "covered_slots");
      const v = planned ? covered / planned : null;
      if (v != null) cells.push({ row: r, col: c, value: v });
    }
  }
  return { rows, cols, cells };
}

function detailedCoverageHeatmap(filtered) {
  // rows = credit goals (3), cols = operation IDs (many) — диагональные заголовки
  const rows = uniq(filtered.planGroup.map((r) => r.credit_goal_label));
  const ops = uniq(filtered.planGroup.map((r) => r.operation_id));
  const colTitles = {};
  const cells = [];
  for (const opId of ops) {
    const opRows = filtered.planGroup.filter((x) => x.operation_id === opId);
    colTitles[opId] = opRows[0]?.operation_title || opId;
    for (const r of rows) {
      const rs = opRows.filter((x) => x.credit_goal_label === r);
      const planned = sumBy(rs, "planned_slots");
      const covered = sumBy(rs, "covered_slots");
      const v = planned ? covered / planned : null;
      if (v != null) cells.push({ row: r, col: opId, value: v });
    }
  }
  return { rows, cols: ops, cells, colTitles };
}

function stageCoverageHeatmap(filtered) {
  // rows = stages, cols = operation IDs sorted by their primary stage
  const stages = uniq(filtered.planGroup.map((r) => r.stage));
  const ops = uniq(filtered.planGroup.map((r) => r.operation_id));

  // Determine each operation's primary stage (most planned_slots)
  const stageOrder = Object.fromEntries(stages.map((s, i) => [s, i]));
  const opPrimaryStage = {};
  for (const opId of ops) {
    const opRows = filtered.planGroup.filter((x) => x.operation_id === opId);
    const byStage = groupBy(opRows, "stage");
    let maxPlanned = -1;
    let primary = stages[0] || "";
    for (const [stage, rs] of byStage) {
      const planned = sumBy(rs, "planned_slots");
      if (planned > maxPlanned) { maxPlanned = planned; primary = stage; }
    }
    opPrimaryStage[opId] = primary;
  }

  // Sort ops by primary stage order, then by operation_id lexically
  const sortedOps = [...ops].sort((a, b) => {
    const sd = (stageOrder[opPrimaryStage[a]] ?? 999) - (stageOrder[opPrimaryStage[b]] ?? 999);
    return sd !== 0 ? sd : a.localeCompare(b);
  });

  const colTitles = {};
  const cells = [];
  const crosses = new Set();
  for (const opId of sortedOps) {
    const opRows = filtered.planGroup.filter((x) => x.operation_id === opId);
    colTitles[opId] = opRows[0]?.operation_title || opId;
    for (const stage of stages) {
      const rs = opRows.filter((x) => x.stage === stage);
      const planned = sumBy(rs, "planned_slots");
      const covered = sumBy(rs, "covered_slots");
      const v = planned ? covered / planned : null;
      if (v != null) cells.push({ row: stage, col: opId, value: v });
      else crosses.add(`${stage}|${opId}`);
    }
  }
  return { rows: stages, cols: sortedOps, cells, colTitles, crosses };
}

function operationPlanRows(filtered) {
  const m = groupBy(filtered.planGroup, (r) => `${r.operation_id}|||${r.credit_goal_label}`);
  const factByOp = groupBy(filtered.factMeasurement, "operation_id");
  const customByOp = groupBy(filtered.customAction, "parent_operation_id");
  const commentsByOp = groupBy(filtered.comments, "operation_id");
  return Array.from(m.values()).map((rows) => {
    const first = rows[0];
    const planned = sumBy(rows, "planned_slots");
    const covered = sumBy(rows, "covered_slots");
    const remaining = sumBy(rows, "remaining_slots");
    const facts = factByOp.get(first.operation_id) || [];
    const clean = facts.filter((f) => f.clean_measurement_flag === "Да");
    return {
      operation_id: first.operation_id,
      operation_title: first.operation_title,
      stage: first.stage,
      credit_goal_label: first.credit_goal_label,
      planned_slots: planned,
      covered_slots: covered,
      remaining_slots: remaining,
      completion_ratio: planned ? covered / planned : 0,
      cleanCoverage: planned ? clean.length / planned : 0,
      cleanMeasurements: clean.length,
      custom_count: (customByOp.get(first.operation_id) || []).length,
      comments_count: (commentsByOp.get(first.operation_id) || []).length,
      status: covered >= planned ? "Закрыто" : covered > 0 ? "Частично" : "Не закрыто",
    };
  }).sort((a, b) => a.completion_ratio - b.completion_ratio);
}

function pivotTimeAbsolute(filtered) {
  // Для каждой (цель × этап): сумма средних по каждой DI-группе
  // = сколько в среднем уходит времени суммарно на все группы этого этапа
  const facts = filtered.factMeasurement;
  const goals = uniq(facts.map((r) => r.credit_goal_label)).sort();
  const stages = uniq(facts.map((r) => r.stage));
  const cells = {};
  let maxVal = 0;
  for (const goal of goals) {
    for (const stage of stages) {
      const rows = facts.filter((r) => r.credit_goal_label === goal && r.stage === stage);
      if (!rows.length) { cells[`${goal}|${stage}`] = null; continue; }
      const byOp = groupBy(rows, "operation_id");
      let total = 0;
      for (const [, opRows] of byOp) {
        const durations = opRows.map((r) => r.duration_min).filter((x) => x != null);
        if (durations.length) total += durations.reduce((a, b) => a + b, 0) / durations.length;
      }
      cells[`${goal}|${stage}`] = total;
      if (total > maxVal) maxVal = total;
    }
  }
  return { goals, stages, cells, max: maxVal };
}

function TimeMatrixAbs({ goals, stages, cells, max }) {
  const cellBg = (v) => {
    if (v == null) return "var(--panel-2)";
    const p = max > 0 ? v / max : 0;
    return `rgba(47, 110, 147, ${0.06 + 0.22 * p})`;
  };
  return (
    <div style={{ overflowX: "auto", paddingTop: 4 }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 3, fontFamily: "var(--font-mono)", fontSize: 12, width: "100%" }}>
        <thead>
          <tr>
            <th style={{ padding: "4px 8px", color: "var(--muted)", fontWeight: 500, fontSize: 11, textAlign: "left" }}></th>
            {stages.map((s) => (
              <th key={s} style={{ padding: "4px 8px", color: "var(--muted)", fontWeight: 500, fontSize: 11, textAlign: "center", whiteSpace: "nowrap" }}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {goals.map((g) => (
            <tr key={g}>
              <th style={{ padding: "6px 8px", color: "var(--ink)", fontWeight: 500, fontSize: 12, textAlign: "left", whiteSpace: "nowrap" }}>{g}</th>
              {stages.map((s) => {
                const v = cells[`${g}|${s}`];
                return (
                  <td key={s} style={{
                    padding: "6px 10px",
                    background: cellBg(v),
                    borderRadius: 4,
                    textAlign: "center",
                    color: "var(--ink)",
                    fontWeight: 500,
                  }}>
                    {v == null ? "—" : v.toFixed(1) + " м"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ marginTop: 12, fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--muted)" }}>
        Σ mean(DI-группа) — сколько в среднем уходит суммарно на этап
      </div>
    </div>
  );
}

function TimeMatrix({ goals, stages, cells }) {
  const cellColor = (v) => {
    if (v == null) return "var(--panel-2)";
    if (v < -0.02) return "rgba(47,138,95,0.14)";
    if (v < 0.02) return "rgba(184,136,31,0.12)";
    if (v < 0.10) return "rgba(181,68,61,0.10)";
    return "rgba(181,68,61,0.22)";
  };
  const textColor = (v) => {
    if (v == null) return "var(--muted)";
    return v < -0.01 ? PALETTE.green : v < 0.02 ? PALETTE.amber : PALETTE.red;
  };
  return (
    <div style={{ overflowX: "auto", paddingTop: 4 }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 3, fontFamily: "var(--font-mono)", fontSize: 12, width: "100%" }}>
        <thead>
          <tr>
            <th style={{ padding: "4px 8px", color: "var(--muted)", fontWeight: 500, fontSize: 11, textAlign: "left" }}></th>
            {stages.map((s) => (
              <th key={s} style={{ padding: "4px 8px", color: "var(--muted)", fontWeight: 500, fontSize: 11, textAlign: "center", whiteSpace: "nowrap" }}>{s}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {goals.map((g) => (
            <tr key={g}>
              <th style={{ padding: "6px 8px", color: "var(--ink)", fontWeight: 500, fontSize: 12, textAlign: "left", whiteSpace: "nowrap" }}>{g}</th>
              {stages.map((s) => {
                const v = cells[`${g}|${s}`];
                return (
                  <td key={s} style={{
                    padding: "6px 10px",
                    background: cellColor(v),
                    borderRadius: 4,
                    textAlign: "center",
                    color: textColor(v),
                    fontWeight: 500,
                  }}>
                    {v == null ? "—" : (v > 0 ? "+" : "") + (v * 100).toFixed(1) + "%"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: "flex", gap: 12, marginTop: 12, fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--muted)" }}>
        <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "rgba(47,138,95,0.14)", marginRight: 4 }} />ниже нормы</span>
        <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "rgba(184,136,31,0.12)", marginRight: 4 }} />около нормы</span>
        <span><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: "rgba(181,68,61,0.22)", marginRight: 4 }} />выше нормы</span>
      </div>
    </div>
  );
}

function OperationsTimeTable({ filtered, openDrill }) {
  const [goal, setGoal] = useStateP(null);
  const goals = uniq(filtered.factMeasurement.map((r) => r.credit_goal_label)).sort();

  const rows = useMemoP(() => {
    const facts = goal
      ? filtered.factMeasurement.filter((r) => r.credit_goal_label === goal)
      : filtered.factMeasurement;
    const m = groupBy(facts, "operation_id");
    return Array.from(m.entries()).map(([opId, opRows]) => {
      const comparable = opRows.filter((r) => r.observed_norm_minutes != null && r.observed_norm_minutes > 0);
      const base = comparable.length ? comparable : opRows;
      const first = opRows[0];
      const durations = base.map((r) => r.duration_min).filter((v) => v != null);
      const norms = base.map((r) => r.observed_norm_minutes ?? r.group_norm_minutes).filter((v) => v != null);
      const ratios = base.map((r) => r.observed_ratio_row ?? r.fact_to_group_norm_ratio).filter((v) => v != null);
      return {
        operation_id: opId,
        operation_title: first.operation_title,
        stage: first.stage,
        count: base.length,
        norm: mean(norms),
        meanFact: mean(durations),
        meanRatio: mean(ratios),
      };
    }).filter((r) => r.meanRatio != null).sort((a, b) => b.meanRatio - a.meanRatio);
  }, [filtered, goal]);

  return (
    <div>
      <div style={{ display: "flex", gap: 6, marginBottom: 14, flexWrap: "wrap" }}>
        {[null, ...goals].map((g) => {
          const label = g ?? "Все цели";
          const active = goal === g;
          return (
            <button key={label} onClick={() => setGoal(g)} style={{
              padding: "3px 12px",
              borderRadius: 4,
              border: `1px solid ${active ? PALETTE.blue : "var(--line)"}`,
              background: active ? "rgba(47,110,147,0.10)" : "transparent",
              color: active ? PALETTE.blue : "var(--muted)",
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              cursor: "pointer",
              fontWeight: active ? 600 : 400,
              transition: "all 120ms",
            }}>{label}</button>
          );
        })}
      </div>
      <DataTable
        title=""
        sub={`${rows.length} DI-групп · сортировка по отклонению`}
        rows={rows}
        searchKey="operation_title"
        initialSort={{ key: "operation_id", dir: "asc" }}
        onRowClick={(r) => openDrill(r.operation_id)}
        columns={[
          { key: "operation_id", label: "DI", linkLike: true, render: (v) => <CellId value={v} onClick={openDrill} />, width: 70 },
          { key: "operation_title", label: "Группа" },
          { key: "stage", label: "Этап", width: 60 },
          { key: "count", label: "n", numeric: true, width: 50 },
          { key: "norm", label: "Норматив", numeric: true, render: (v) => fmtNum(v, 0) + " м" },
          { key: "meanFact", label: "Ср. факт", numeric: true, render: (v) => fmtNum(v, 0) + " м" },
          { key: "meanRatio", label: "Отклонение", numeric: true, render: (v) => <CellDelta value={v - 1} /> },
        ]}
      />
    </div>
  );
}

// ---------- 3. TIME ----------
function TimePage({ filtered, openDrill }) {
  const m = calcMetrics(filtered);
  const goalRows = useMemoP(() => dimensionTime(filtered, "credit_goal_label"), [filtered]);
  const stageRows = useMemoP(() => dimensionTime(filtered, "stage"), [filtered]);
  const opTime = useMemoP(() => operationTimeRows(filtered), [filtered]);
  const opTimeByGoal = useMemoP(() => operationTimeByCreditGoal(filtered), [filtered]);
  const pivot = useMemoP(() => pivotTimeTable(filtered), [filtered]);
  const pivotAbs = useMemoP(() => pivotTimeAbsolute(filtered), [filtered]);

  return (
    <div className="page-enter" style={{ display: "grid", gap: 16 }}>
      <div className="grid cols-3">
        <KpiCard index={0} eyebrow="Фактическое время" value={Math.round(m.factDuration)} format={fmtInt} unit="мин" hint="Без визуальных выбросов" hintMono="fact_min" />
        <KpiCard index={1} eyebrow="Нормативное время" value={Math.round(m.normDuration)} format={fmtInt} unit="мин" hint="Без визуальных выбросов" hintMono="norm_min" />
        <KpiCard index={2} eyebrow="Отклонение" value={m.timeDeltaPct} format={fmtSignedPct} delta={m.timeDeltaPct}
          hint={fmtSigned(Math.round(m.timeDelta)) + " мин"} hintMono="delta" />
      </div>

      <Rule label="Где время уходит" />
      <div className="grid cols-2">
        <ChartCard title="Отклонение по целям кредита" sub="чистые замеры · факт / наблюд. норматив − 1">
          <BarList data={goalRows.map((r) => ({ label: r.label, value: r.ratio }))} format={fmtSignedPct} signed colorBySign />
        </ChartCard>
        <ChartCard title="Отклонение по этапам" sub="чистые замеры · факт / наблюд. норматив − 1">
          <BarList data={stageRows.map((r) => ({ label: r.label, value: r.ratio }))} format={fmtSignedPct} signed colorBySign />
        </ChartCard>
      </div>
      <div className="grid cols-2">
        <ChartCard title="Цель × этап: отклонение от норматива" sub="факт / наблюд. норматив − 1 · чистые замеры">
          <TimeMatrix goals={pivot.goals} stages={pivot.stages} cells={pivot.cells} />
        </ChartCard>
        <ChartCard title="Цель × этап: суммарное среднее время" sub="сумма средних по DI-группам, мин · все замеры">
          <TimeMatrixAbs goals={pivotAbs.goals} stages={pivotAbs.stages} cells={pivotAbs.cells} max={pivotAbs.max} />
        </ChartCard>
      </div>

      <ChartCard title="Норматив × средний факт" sub="Каждая точка — DI-группа, размер = объём замеров">
        <Scatter
          points={opTime.map((r) => ({
            x: r.norm,
            y: r.meanFact,
            label: `${r.operation_id} · ${r.operation_title}`,
            size: r.count,
          }))}
          xLabel="норматив, мин"
          yLabel="средний факт, мин"
          height={320}
        />
      </ChartCard>

      <Rule label="Отклонение по группам" />
      <OperationsTimeTable filtered={filtered} openDrill={openDrill} />

      <Rule label="Распределение длительности по целям кредита" />
      {Object.entries(opTimeByGoal).map(([goal, items]) => (
        <ChartCard key={goal} title={`Распределение · ${goal}`} sub="IQR · среднее · норматив · все DI-группы цели">
          <Boxplot items={items} height={320} />
        </ChartCard>
      ))}
    </div>
  );
}

function pivotTimeTable(filtered) {
  const clean = filtered.factMeasurement.filter(
    (r) => r.clean_measurement_flag === "Да"
      && r.observed_norm_minutes != null
      && r.observed_norm_minutes > 0
  );
  const goals = uniq(clean.map((r) => r.credit_goal_label)).sort();
  const stages = uniq(clean.map((r) => r.stage));
  const cells = {};
  for (const goal of goals) {
    for (const stage of stages) {
      const rows = clean.filter((r) => r.credit_goal_label === goal && r.stage === stage);
      if (!rows.length) { cells[`${goal}|${stage}`] = null; continue; }
      const fact = sumBy(rows, "duration_min");
      const norm = sumBy(rows, "observed_norm_minutes");
      cells[`${goal}|${stage}`] = norm > 0 ? fact / norm - 1 : null;
    }
  }
  return { goals, stages, cells };
}

function dimensionTime(filtered, field) {
  // Повторяет логику слайса "clean_comparable":
  // только чистые замеры с известной observed_norm_minutes
  const clean = filtered.factMeasurement.filter(
    (r) => r.clean_measurement_flag === "Да"
      && r.observed_norm_minutes != null
      && r.observed_norm_minutes > 0
  );
  const m = groupBy(clean, field);
  return Array.from(m.entries()).map(([label, rows]) => {
    const fact = sumBy(rows, "duration_min");
    const norm = sumBy(rows, "observed_norm_minutes");
    const ratio = norm > 0 ? fact / norm - 1 : 0;
    return { label, delta: Math.round(fact - norm), ratio, n: rows.length };
  }).sort((a, b) => Math.abs(b.ratio) - Math.abs(a.ratio));
}

function operationTimeRows(filtered) {
  const m = groupBy(filtered.factMeasurement, "operation_id");
  return Array.from(m.entries()).map(([opId, rows]) => {
    const comparable = rows.filter((r) => r.observed_norm_minutes != null && r.observed_norm_minutes > 0);
    const baseRows = comparable.length ? comparable : rows;
    const first = rows[0];
    const durations = baseRows.map((r) => r.duration_min).filter((v) => v != null);
    const ratios = baseRows.map((r) => r.observed_ratio_row ?? r.fact_to_group_norm_ratio).filter((v) => v != null);
    const norms = baseRows.map((r) => r.observed_norm_minutes ?? r.group_norm_minutes).filter((v) => v != null);
    return {
      operation_id: opId,
      operation_title: first.operation_title,
      stage: first.stage,
      count: baseRows.length,
      norm: mean(norms),
      meanFact: mean(durations),
      meanRatio: mean(ratios),
      durations,
    };
  }).sort((a, b) => b.count - a.count);
}

function operationTimeByCreditGoal(filtered) {
  const goals = uniq(filtered.factMeasurement.map((r) => r.credit_goal_label)).sort();
  const result = {};
  for (const goal of goals) {
    const goalRows = filtered.factMeasurement.filter((r) => r.credit_goal_label === goal);
    const byOp = groupBy(goalRows, "operation_id");
    result[goal] = Array.from(byOp.entries()).map(([opId, rows]) => {
      const comparable = rows.filter((r) => r.observed_norm_minutes != null && r.observed_norm_minutes > 0);
      const baseRows = comparable.length ? comparable : rows;
      const durations = baseRows.map((r) => r.duration_min).filter((v) => v != null);
      const norms = baseRows.map((r) => r.observed_norm_minutes ?? r.group_norm_minutes).filter((v) => v != null);
      return { label: opId, durations, norm: mean(norms), mean: mean(durations), n: baseRows.length };
    }).filter((it) => it.durations.length > 0).sort((a, b) => a.label.localeCompare(b.label));
  }
  return result;
}

// ---------- 4. ADJUSTMENT ----------
function AdjustmentPage({ filtered, openDrill }) {
  const m = calcMetrics(filtered);
  const priorityCounts = useMemoP(() => {
    const g = groupBy(filtered.remainingSlot, "priority");
    return ["Высокий", "Средний", "Низкий"].map((p) => ({ label: p, value: (g.get(p) || []).length, color: p === "Высокий" ? PALETTE.red : p === "Средний" ? PALETTE.amber : PALETTE.ink }));
  }, [filtered]);

  return (
    <div className="page-enter" style={{ display: "grid", gap: 16 }}>
      <div className="grid cols-4">
        <KpiCard index={0} eyebrow="Остаток" value={m.remainingSlots} format={fmtInt} hint="Незакрытые плановые слоты" hintMono="planned − covered" />
        <KpiCard index={1} eyebrow="Сверхплановый факт" value={m.extraFact} format={fmtInt} hint="Мягкая корректировка" hintMono="extra" />
        <KpiCard index={2} eyebrow="Повторить замер" value={m.requiredRemeasure} format={fmtInt} hint="По методологии" hintMono="re-measure" />
        <KpiCard index={3} eyebrow="Изменений в плане" value={filtered.adjustedChanges.length} format={fmtInt} hint="Все источники" hintMono="changes" />
      </div>

      <div className="grid cols-2">
        <ChartCard title="Остаток по приоритетам" sub="Слоты к дозамеру">
          <div style={{ paddingTop: 8 }}>
            <DonutChart data={priorityCounts} label={fmtInt(m.remainingSlots)} sublabel="К дозамеру" />
          </div>
        </ChartCard>
        <ChartCard title="План → скорректированный план" sub="Слоты, кумулятивно">
          <Waterfall steps={[
            { label: "Целевой план", value: m.plannedSlots, type: "base" },
            { label: "Сверх плана", value: m.extraFact, type: "positive" },
            { label: "Custom к разбору", value: m.customUnmatched, type: "positive" },
            { label: "Повторный замер", value: m.requiredRemeasure, type: "positive" },
            { label: "Итог", value: m.adjustedMethodology, type: "base" },
          ]} />
        </ChartCard>
      </div>

      <Rule label="Очередь на дозамер" />
      <DataTable
        title="Незакрытые слоты"
        sub={`${filtered.remainingSlot.length} строк`}
        rows={filtered.remainingSlot}
        searchKey="operation_title"
        initialSort={{ key: "priority", dir: "asc" }}
        columns={[
          { key: "master_task_key", label: "Slot ID", mono: true, width: 160 },
          { key: "operation_id", label: "DI", linkLike: true, render: (v) => <CellId value={v} onClick={openDrill} />, width: 70 },
          { key: "operation_title", label: "Группа" },
          { key: "stage", label: "Этап" },
          { key: "credit_goal_label", label: "Цель" },
          { key: "planned_minutes", label: "Мин.", numeric: true, render: (v) => fmtNum(v, 0) },
          { key: "tail_assignee", label: "Ответственный" },
          { key: "priority", label: "Приоритет", render: (v) => <Pill tone={v === "Высокий" ? "bad" : v === "Средний" ? "warn" : "info"} dot={false}>{v}</Pill> },
          { key: "remaining_comment", label: "Комментарий", muted: true },
        ]}
      />

      <Rule label="Автоматическая корректировка" />
      <DataTable
        title="Изменения плана"
        sub={`${filtered.adjustedChanges.length} автозаписей`}
        rows={filtered.adjustedChanges}
        searchKey="recommended_action"
        initialSort={{ key: "confidence", dir: "desc" }}
        columns={[
          { key: "change_type", label: "Тип" },
          { key: "source_type", label: "Источник", render: (v) => <Pill tone={v === "Auto" ? "info" : v === "Audit" ? "warn" : "neutral"} dot={false}>{v}</Pill> },
          { key: "operation_id", label: "DI", linkLike: true, render: (v) => <CellId value={v} onClick={openDrill} />, width: 70 },
          { key: "stage", label: "Этап" },
          { key: "credit_goal_label", label: "Цель" },
          { key: "change_slots", label: "Слотов", numeric: true },
          { key: "confidence", label: "Уверенность", numeric: true, render: (v) => <CellBar value={v} max={1} format={fmtPct} /> },
          { key: "requires_manual_review", label: "Ручной разбор", render: (v) => v === "Да" ? <Pill tone="warn">да</Pill> : <span style={{ color: "var(--muted)" }}>нет</span> },
          { key: "recommended_action", label: "Действие" },
        ]}
      />
    </div>
  );
}

Object.assign(window, { OverviewPage, PlanPage, TimePage, AdjustmentPage, getFilteredAll, calcMetrics });
