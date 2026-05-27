// Pages 5–8: Custom, Comments, Quality, Drill

const { useState: useStateP2, useMemo: useMemoP2 } = React;

// ---------- 5. CUSTOM ----------
function CustomCountMatrix({ goals, stages, cells }) {
  const maxVal = Math.max(1, ...Object.values(cells));
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr>
            <th style={{ textAlign: "left", padding: "5px 10px", width: 100, fontWeight: 500, color: "var(--muted)", whiteSpace: "nowrap" }}>Цель кредита</th>
            {stages.map((s) => (
              <th key={s} style={{ padding: "5px 8px", fontWeight: 500, color: "var(--muted)", whiteSpace: "nowrap", textAlign: "center" }}>{s}</th>
            ))}
            <th style={{ padding: "5px 8px", fontWeight: 600, color: "var(--ink)", textAlign: "center", whiteSpace: "nowrap" }}>Итого</th>
          </tr>
        </thead>
        <tbody>
          {goals.map((g) => {
            const rowTotal = stages.reduce((s, st) => s + (cells[`${g}|${st}`] || 0), 0);
            return (
              <tr key={g}>
                <td style={{ padding: "5px 10px", fontWeight: 500, fontSize: 12, whiteSpace: "nowrap" }}>{g}</td>
                {stages.map((s) => {
                  const v = cells[`${g}|${s}`] || 0;
                  const p = v / maxVal;
                  const bg = v === 0 ? "transparent" : `rgba(47,138,95,${0.08 + 0.34 * p})`;
                  return (
                    <td key={s} style={{ padding: "5px 8px", textAlign: "center", background: bg, fontFamily: "var(--font-mono)", fontSize: 12, borderRadius: 2 }}>
                      {v > 0 ? v : <span style={{ opacity: 0.2, fontFamily: "inherit" }}>—</span>}
                    </td>
                  );
                })}
                <td style={{ padding: "5px 8px", textAlign: "center", fontFamily: "var(--font-mono)", fontWeight: 600, fontSize: 12 }}>{rowTotal}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td style={{ padding: "5px 10px", fontWeight: 600, fontSize: 12 }}>Итого</td>
            {stages.map((s) => {
              const colTotal = goals.reduce((acc, g) => acc + (cells[`${g}|${s}`] || 0), 0);
              return (
                <td key={s} style={{ padding: "5px 8px", textAlign: "center", fontFamily: "var(--font-mono)", fontWeight: 600, fontSize: 12, borderTop: "1px solid var(--line)" }}>{colTotal}</td>
              );
            })}
            <td style={{ padding: "5px 8px", textAlign: "center", fontFamily: "var(--font-mono)", fontWeight: 600, fontSize: 12, borderTop: "1px solid var(--line)" }}>
              {goals.reduce((acc, g) => acc + stages.reduce((s, st) => s + (cells[`${g}|${st}`] || 0), 0), 0)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CustomPage({ filtered, openDrill }) {
  const matched = filtered.customAction.filter((r) => r.match_status !== "Не сопоставлено");
  const unmatched = filtered.customAction.filter((r) => r.match_status === "Не сопоставлено");
  const insideDI = filtered.customAction.filter((r) => r.custom_type === "Кастомная операция внутри DI");
  const labelMap = useMemoP2(() => {
    const D = window.MOCK_DATA;
    return Object.fromEntries((D.operations || []).map((op) => [op.operation_id, op.operation_title]));
  }, []);

  const byType = useMemoP2(() => {
    const m = groupBy(filtered.customAction, "custom_type");
    const colors = [PALETTE.green, "#66aa84", "#a8d4ba"];
    return Array.from(m.entries()).map(([label, rows], i) => ({ label, value: rows.length, color: colors[i % colors.length] }));
  }, [filtered]);
  const byStage = useMemoP2(() => {
    return Array.from(groupBy(filtered.customAction, "stage").entries())
      .map(([label, rows]) => ({ label, value: rows.length }))
      .sort((a, b) => b.value - a.value);
  }, [filtered]);
  const byGoal = useMemoP2(() => {
    return Array.from(groupBy(filtered.customAction, "credit_goal_label").entries())
      .map(([label, rows]) => ({ label, value: rows.length }))
      .sort((a, b) => b.value - a.value);
  }, [filtered]);
  const byAuditor = useMemoP2(() => {
    return Array.from(groupBy(filtered.customAction, "auditor").entries())
      .map(([label, rows]) => ({ label, value: rows.length }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  }, [filtered]);
  const customMatrix = useMemoP2(() => {
    const goals = uniq(filtered.customAction.map((r) => r.credit_goal_label)).filter(Boolean).sort();
    const stages = uniq(filtered.customAction.map((r) => r.stage)).filter(Boolean).sort();
    const cells = {};
    for (const row of filtered.customAction) {
      if (!row.credit_goal_label || !row.stage) continue;
      const key = `${row.credit_goal_label}|${row.stage}`;
      cells[key] = (cells[key] || 0) + 1;
    }
    return { goals, stages, cells };
  }, [filtered]);

  return (
    <div className="page-enter" style={{ display: "grid", gap: 16 }}>
      <div className="grid cols-4">
        <KpiCard index={0} eyebrow="Всего операций" value={filtered.customAction.length} format={fmtInt} hint="Действия и группы" hintMono="all" />
        <KpiCard index={1} eyebrow="Внутри DI" value={insideDI.length} format={fmtInt} hint="Операции в плане" hintMono="inside" />
        <KpiCard index={2} eyebrow="Сопоставлено" value={matched.length} format={fmtInt} hint="Надёжно или условно" hintMono="matched" />
        <KpiCard index={3} eyebrow="Не сопоставлено" value={unmatched.length} format={fmtInt} hint="К ручному разбору" hintMono="manual" />
      </div>

      <Rule label="Структура операций" />
      <div className="grid cols-3">
        <ChartCard title="Цели кредита" sub="кол-во операций">
          <BarList data={byGoal} color={PALETTE.green} />
        </ChartCard>
        <ChartCard title="Этапы" sub="кол-во операций">
          <BarList data={byStage} color="#66aa84" />
        </ChartCard>
        <ChartCard title="Типы операций" sub="доля от всех">
          <div style={{ paddingTop: 8 }}>
            <DonutChart data={byType} sublabel="Всего" />
          </div>
        </ChartCard>
      </div>

      <Rule label="Где размещают операции · цели кредита × этап" />
      <ChartCard title="Матрица: цели кредита × этап" sub="кол-во операций">
        <CustomCountMatrix goals={customMatrix.goals} stages={customMatrix.stages} cells={customMatrix.cells} />
      </ChartCard>

      <ChartCard title="Проверяющие · top-10" sub="кол-во операций">
        <BarList data={byAuditor} color={PALETTE.green} maxRows={10} />
      </ChartCard>

      <Rule label="Маппинг операций · где должна быть → куда добавили" />
      <ChartCard title="Канонич. DI-группа → место добавления" sub="Sankey: LLM-маппинг · толщина потока пропорциональна кол-ву операций">
        <Sankey items={filtered.customAction} height={620} labelMap={labelMap} />
      </ChartCard>

      <Rule label="Реестры" />
      <DataTable
        title="Сопоставленные операции"
        sub={`${matched.length} строк · LLM-маппинг`}
        rows={matched}
        searchKey="custom_item_text"
        initialSort={{ key: "match_confidence", dir: "desc" }}
        columns={[
          { key: "custom_item_text", label: "Операция" },
          { key: "parent_operation_id", label: "Добавлено в", linkLike: true, render: (v) => <CellId value={v} onClick={openDrill} />, width: 80 },
          { key: "matched_operation_id", label: "Соответствует", linkLike: true, render: (v) => <CellId value={v} onClick={openDrill} />, width: 80 },
          { key: "matched_operation_title", label: "Название группы" },
          { key: "match_scope", label: "Охват", render: (v) => {
            const tone = v === "same_goal_same_stage" ? "good" : v === "same_goal_diff_stage" ? "warn" : v === "cross_goal" ? "info" : "neutral";
            const label = v === "same_goal_same_stage" ? "цель+этап" : v === "same_goal_diff_stage" ? "цель" : v === "cross_goal" ? "кросс" : v || "—";
            return <Pill tone={tone} dot={false}>{label}</Pill>;
          }},
          { key: "match_confidence", label: "Уверен.", numeric: true, render: (v) => <CellBar value={v} max={1} format={fmtPct} tone="good" /> },
          { key: "match_reasoning", label: "Обоснование", muted: true },
        ]}
      />
      <DataTable
        title="Требуют ручного разбора"
        sub={`${unmatched.length} строк · confidence < 0.4`}
        rows={unmatched}
        searchKey="custom_item_text"
        columns={[
          { key: "custom_item_text", label: "Операция" },
          { key: "parent_operation_id", label: "Группа", linkLike: true, render: (v) => <CellId value={v} onClick={openDrill} />, width: 80 },
          { key: "parent_stage", label: "Этап" },
          { key: "parent_credit_goal_label", label: "Цель" },
          { key: "match_confidence", label: "Best score", numeric: true, render: (v) => <CellBar value={v} max={1} format={fmtPct} tone="good" /> },
          { key: "match_reasoning", label: "Причина", muted: true },
        ]}
      />
    </div>
  );
}

// ---------- 6. COMMENTS — synthesis helpers ----------

function commentsSeverityTone(severity) {
  if (severity === "Критичная" || severity === "Высокая") return "bad";
  if (severity === "Средняя" || severity === "Замечание") return "warn";
  if (severity === "Низкая" || severity === "Информация") return "info";
  return "neutral";
}

function commentsUrgencyTone(urgency) {
  if (urgency === "Высокий") return "bad";
  if (urgency === "Средний") return "warn";
  return "good";
}

function commentsUrgencyColor(urgency) {
  if (urgency === "Высокий") return PALETTE.red;
  if (urgency === "Средний") return PALETTE.amber;
  return PALETTE.green;
}

function truncateText(value, limit = 190) {
  const textValue = String(value || "").trim();
  if (!textValue || textValue.length <= limit) return textValue;
  return `${textValue.slice(0, limit).trim()}…`;
}

function collectProcessActions(processFeedback) {
  const sections = [
    ...(processFeedback.by_operation || []),
    ...(processFeedback.by_stage || []),
    ...(processFeedback.by_credit_goal || []),
  ];
  const seen = new Set();
  const actions = [];
  for (const item of sections) {
    for (const action of item.action_items || []) {
      const key = String(action).trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      actions.push({
        action: key,
        source: item.operation_id || item.stage || item.credit_goal_label || "",
        urgency: item.urgency || "Средний",
        comment_count: item.comment_count || 0,
      });
    }
  }
  return actions.sort((a, b) => {
    const order = { "Высокий": 0, "Средний": 1, "Низкий": 2 };
    return (order[a.urgency] ?? 3) - (order[b.urgency] ?? 3) || b.comment_count - a.comment_count;
  });
}

function collectProcessProblems(processFeedback) {
  const sections = [
    ...(processFeedback.by_stage || []),
    ...(processFeedback.by_operation || []),
    ...(processFeedback.by_credit_goal || []),
  ];
  const problems = [];
  for (const item of sections) {
    for (const problem of item.main_problems || []) {
      problems.push({
        ...problem,
        source: item.operation_id || item.stage || item.credit_goal_label || "",
        title: item.operation_title || item.stage || item.credit_goal_label || "",
        urgency: item.urgency || "Средний",
      });
    }
  }
  return problems.sort((a, b) => (b.frequency || 0) - (a.frequency || 0));
}

function AuditorProfilePanel({ profile, openDrill }) {
  const [expandedObs, setExpandedObs] = useStateP2(0);
  const styleTone = { "Детальный": "info", "Краткий": "neutral", "Технический": "violet", "Оценочный": "warn" };
  const toneTone = { "Нейтральный": "neutral", "Проблемно-ориентированный": "bad", "Конструктивный": "good" };
  const observations = profile.key_observations || [];
  const focus = profile.focus || {};

  return (
    <div className="auditor-panel">
      <div className="auditor-hero">
        <div>
          <div className="section-kicker">Проверяющий</div>
          <h3>{profile.auditor}</h3>
        </div>
        <div className="auditor-hero-pills">
          <Pill tone={styleTone[profile.communication_style] || "neutral"} dot={false}>{profile.communication_style}</Pill>
          <Pill tone={toneTone[profile.tone] || "neutral"} dot={false}>{profile.tone}</Pill>
          <Pill tone="neutral" dot={false}>{profile.attention_type || "Фокус не указан"}</Pill>
        </div>
      </div>

      <p className="auditor-summary">{profile.profile_summary}</p>

      <div className="auditor-focus-grid">
        <div>
          <div className="section-kicker">Этапы</div>
          <div className="chip-row">
            {(focus.top_stages || []).map((stage) => <Pill key={stage} tone="info" dot={false}>{stage}</Pill>)}
          </div>
        </div>
        <div>
          <div className="section-kicker">Цели кредита</div>
          <div className="chip-row">
            {(focus.top_credit_goals || []).map((goal) => <Pill key={goal} tone="violet" dot={false}>{goal}</Pill>)}
          </div>
        </div>
        <div>
          <div className="section-kicker">Операции</div>
          <div className="chip-row">
            {(focus.top_operations || []).map((op) => (
              <button key={op.operation_id} className="pill-button" onClick={() => openDrill(op.operation_id)} title={op.operation_title}>
                <Pill tone="neutral" dot={false}>{op.operation_id} · {op.comment_count}</Pill>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="observation-list">
        <div className="section-kicker">Ключевые наблюдения</div>
        {observations.map((obs, index) => (
          <div
            key={`${obs.theme}-${index}`}
            className={`observation-row ${expandedObs === index ? "active" : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => setExpandedObs(expandedObs === index ? null : index)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setExpandedObs(expandedObs === index ? null : index);
              }
            }}
          >
            <div className="observation-head">
              <span className="observation-theme">{obs.theme}</span>
              <span className="observation-meta">
                <Pill tone={commentsSeverityTone(obs.severity)} dot={false}>{obs.severity}</Pill>
                <span>{fmtInt(obs.frequency)}</span>
              </span>
            </div>
            <p>{obs.summary}</p>
            {expandedObs === index && (
              <div className="observation-detail">
                {obs.representative_quote && <blockquote>«{obs.representative_quote}»</blockquote>}
                <div className="chip-row">
                  {(obs.affected_operations || []).map((operationId) => (
                    <button key={operationId} className="pill-button" onClick={(event) => { event.stopPropagation(); openDrill(operationId); }}>
                      <Pill tone="neutral" dot={false}>{operationId}</Pill>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="profile-signal-grid">
        <div className="signal-panel risk">
          <div className="section-kicker">Риск-сигналы</div>
          <ul>
            {(profile.risk_signals || []).map((signal, index) => <li key={index}>{signal}</li>)}
          </ul>
        </div>
        <div className="signal-stack">
          {profile.unique_insight && (
            <div className="signal-panel insight">
              <div className="section-kicker">Уникальный инсайт</div>
              <p>{profile.unique_insight}</p>
            </div>
          )}
          {(profile.positive_signals || []).length > 0 && (
            <div className="signal-panel positive">
              <div className="section-kicker">Позитивные сигналы</div>
              <ul>
                {profile.positive_signals.map((signal, index) => <li key={index}>{signal}</li>)}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ProcessFeedbackCard({ item, openDrill, featured = false }) {
  const [expanded, setExpanded] = useStateP2(featured);
  const urgencyTone = commentsUrgencyTone(item.urgency);
  const urgencyColor = commentsUrgencyColor(item.urgency);
  const problems = item.main_problems || [];
  const actions = item.action_items || [];
  const title = item.operation_title || item.stage || item.credit_goal_label || "Без названия";
  const firstProblem = problems[0];

  return (
    <article className={`feedback-card ${featured ? "featured" : ""}`} style={{ borderTopColor: urgencyColor }}>
      <header className="feedback-card-head">
        <div>
          <div className="feedback-meta">
            {item.operation_id && (
              <button className="feedback-op-link" onClick={() => openDrill && openDrill(item.operation_id)}>{item.operation_id}</button>
            )}
            <Pill tone={urgencyTone} dot={false}>{item.urgency}</Pill>
            <span>{fmtInt(item.comment_count)} комм.</span>
            {item.stage && !item.operation_id && <span>{item.stage}</span>}
          </div>
          <h4>{title}</h4>
          {item.operation_id && item.stage && <div className="feedback-sub">{item.stage}</div>}
        </div>
        <button className="icon-btn" onClick={() => setExpanded(!expanded)}>{expanded ? "Свернуть" : "Детали"}</button>
      </header>

      <p className="feedback-summary">{item.feedback_summary}</p>

      {firstProblem && (
        <div className="feedback-leading-problem">
          <span className="freq">{fmtInt(firstProblem.frequency)}</span>
          <span>{firstProblem.problem}</span>
        </div>
      )}

      {actions.length > 0 && (
        <div className="feedback-action-preview">
          <div className="section-kicker">Действия</div>
          <ol>
            {actions.slice(0, expanded ? actions.length : 2).map((action, index) => <li key={index}>{action}</li>)}
          </ol>
        </div>
      )}

      {expanded && (
        <div className="feedback-details">
          {problems.length > 0 && (
            <div>
              <div className="section-kicker">Проблемы</div>
              <div className="problem-stack">
                {problems.map((problem, index) => (
                  <div key={index} className="problem-card">
                    <div className="problem-card-meta">
                      <span className="freq">{fmtInt(problem.frequency)}</span>
                      <Pill tone={commentsSeverityTone(problem.severity)} dot={false}>{problem.severity || "Без оценки"}</Pill>
                      <span>{(problem.mentioned_by || []).filter(Boolean).join(", ") || "Автор не указан"}</span>
                    </div>
                    <p>{problem.problem}</p>
                    {(problem.top_affected_operations || []).length > 0 && (
                      <div className="chip-row">
                        {problem.top_affected_operations.map((operationId) => (
                          <button key={operationId} className="pill-button" onClick={() => openDrill && openDrill(operationId)}>
                            <Pill tone="neutral" dot={false}>{operationId}</Pill>
                          </button>
                        ))}
                      </div>
                    )}
                    {problem.representative_quote && <blockquote>«{truncateText(problem.representative_quote, 220)}»</blockquote>}
                  </div>
                ))}
              </div>
            </div>
          )}
          {item.distinguishing_issues && (
            <div className="signal-panel insight">
              <div className="section-kicker">Специфика</div>
              <p>{item.distinguishing_issues}</p>
            </div>
          )}
          {(item.positive_aspects || []).length > 0 && (
            <div className="signal-panel positive">
              <div className="section-kicker">Позитивные аспекты</div>
              <ul>
                {item.positive_aspects.map((aspect, index) => <li key={index}>{aspect}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

// ---------- 6. COMMENTS ----------
function CommentsPage({ filtered, openDrill }) {
  const D = window.MOCK_DATA;
  const comments = filtered.comments;
  const auditorComments = comments.filter((row) => row.auditor);
  const rawComments = D._raw?.comment_analysis?.comments || [];
  const rawAuditorComments = rawComments.filter((row) => row.auditor);
  const auditorProfiles = D.auditor_structured_profiles || [];
  const processFeedback = D.process_feedback_synthesis || {};
  const fallbackProfiles = useMemoP2(() => buildAuditorProfiles(filtered), [filtered]);
  const profilesForCount = auditorProfiles.length ? auditorProfiles : fallbackProfiles;
  const auditorCommentCount = auditorProfiles.reduce((acc, profile) => acc + (Number(profile.comment_count) || 0), 0) || auditorComments.length;
  const critical = auditorComments.filter((row) => row.severity === "Критичная");
  const actionable = auditorComments.filter((row) => row.actionability_score >= 0.65);
  const rawUnclassified = (rawAuditorComments.length ? rawAuditorComments : rawComments).filter((row) => row.topic === "Не классифицировано").length;
  const highOperationCount = (processFeedback.by_operation || []).filter((row) => row.urgency === "Высокий").length;
  const processActions = useMemoP2(() => collectProcessActions(processFeedback), [processFeedback]);
  const topProblems = useMemoP2(() => collectProcessProblems(processFeedback).slice(0, 4), [processFeedback]);

  const [selectedAuditor, setSelectedAuditor] = useStateP2(() => auditorProfiles[0]?.auditor || null);
  const [feedbackView, setFeedbackView] = useStateP2("operations");

  const currentProfile = auditorProfiles.find((profile) => profile.auditor === selectedAuditor) || auditorProfiles[0];
  const feedbackTabs = [
    { id: "operations", label: "Операции", count: (processFeedback.by_operation || []).length },
    { id: "stages", label: "Этапы", count: (processFeedback.by_stage || []).length },
    { id: "goals", label: "Цели кредита", count: (processFeedback.by_credit_goal || []).length },
  ];
  const feedbackItems = useMemoP2(() => {
    const source =
      feedbackView === "operations"
        ? processFeedback.by_operation || []
        : feedbackView === "stages"
          ? processFeedback.by_stage || []
          : processFeedback.by_credit_goal || [];
    return source.slice().sort((a, b) => (b.comment_count || 0) - (a.comment_count || 0));
  }, [feedbackView, processFeedback]);

  const byTopic = useMemoP2(() => {
    return Array.from(groupBy(auditorComments, "topic").entries())
      .map(([label, rows]) => ({ label, value: rows.length }))
      .sort((a, b) => b.value - a.value);
  }, [auditorComments]);

  const heatmap = useMemoP2(() => {
    const rows = profilesForCount.map((profile) => profile.auditor).filter(Boolean).slice(0, 9);
    const cols = byTopic.map((row) => row.label).filter(Boolean).slice(0, 8);
    const cells = [];
    for (const auditor of rows) {
      for (const topic of cols) {
        const value = auditorComments.filter((row) => row.auditor === auditor && row.topic === topic).length;
        if (value > 0) cells.push({ row: auditor, col: topic, value });
      }
    }
    return { rows, cols, cells };
  }, [auditorComments, profilesForCount, byTopic]);

  return (
    <div className="page-enter comments-page">
      <div className="grid cols-3">
        <KpiCard index={0} eyebrow="Комментарии с проверяющим" value={auditorCommentCount} format={fmtInt} hint={`${fmtInt(profilesForCount.length)} профилей`} hintMono="auditors" />
        <KpiCard index={1} eyebrow="Ценные комментарии" value={actionable.length} format={fmtInt} hint="actionability ≥ 65%" hintMono="priority" />
        <KpiCard index={2} eyebrow="Критичные" value={critical.length} format={fmtInt} hint="только с проверяющим" hintMono="critical" />
      </div>

      <Rule label="Сводка" right={`${fmtInt(rawUnclassified)} сырых тем без классификации`} />
      <div className="comments-summary-grid">
        <ChartCard title="Главные сигналы процесса" sub={`${fmtInt(highOperationCount)} операций с высоким urgency`}>
          <div className="signal-list">
            {topProblems.map((problem, index) => (
              <div key={`${problem.source}-${index}`} className="signal-row">
                <span className="signal-rank">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <div className="signal-title">{problem.problem}</div>
                  <div className="signal-meta">
                    <span>{problem.source}</span>
                    <span>{fmtInt(problem.frequency)} упомин.</span>
                    <span>{(problem.mentioned_by || []).slice(0, 4).join(", ")}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </ChartCard>
        <ChartCard title="Быстрые действия" sub={`${fmtInt(processActions.length)} action items из LLM-синтеза`}>
          <ol className="action-board">
            {processActions.slice(0, 6).map((action, index) => (
              <li key={index}>
                <Pill tone={commentsUrgencyTone(action.urgency)} dot={false}>{action.source || action.urgency}</Pill>
                <span>{action.action}</span>
              </li>
            ))}
          </ol>
        </ChartCard>
      </div>

      <Rule label="Портреты проверяющих" right={`${fmtInt(auditorCommentCount)} комментариев`} />
      {auditorProfiles.length > 0 ? (
        <div className="auditor-workbench">
          <aside className="auditor-list">
            {auditorProfiles.map((profile) => {
              const selected = currentProfile?.auditor === profile.auditor;
              const observations = profile.key_observations || [];
              const maxFrequency = Math.max(0, ...observations.map((obs) => Number(obs.frequency) || 0));
              return (
                <button key={profile.auditor} className={`auditor-list-row ${selected ? "active" : ""}`} onClick={() => setSelectedAuditor(profile.auditor)}>
                  <span className="name">{profile.auditor}</span>
                  <span className="count">{fmtInt(profile.comment_count)}</span>
                  <span className="meta">{profile.communication_style} · {profile.tone}</span>
                  <span className="bar"><i style={{ width: `${Math.min(100, maxFrequency * 4)}%` }} /></span>
                </button>
              );
            })}
          </aside>
          {currentProfile && <AuditorProfilePanel profile={currentProfile} openDrill={openDrill} />}
        </div>
      ) : (
        <ChartCard title="Портреты проверяющих" sub="Файл не загружен">
          <div className="empty-note">auditor_structured_profiles.json не найден в витрине.</div>
        </ChartCard>
      )}

      <Rule label="Процессная обратная связь" right={`${fmtInt(processActions.length)} действий`} />
      <div className="feedback-tabs">
        {feedbackTabs.map((tab) => (
          <button key={tab.id} className={feedbackView === tab.id ? "active" : ""} onClick={() => setFeedbackView(tab.id)}>
            <span>{tab.label}</span>
            <b>{fmtInt(tab.count)}</b>
          </button>
        ))}
      </div>
      <div className={`feedback-grid ${feedbackView === "operations" ? "two" : "one"}`}>
        {feedbackItems.map((item, index) => (
          <ProcessFeedbackCard
            key={item.operation_id || item.stage || item.credit_goal_label || index}
            item={item}
            openDrill={openDrill}
            featured={feedbackView !== "operations" && index === 0}
          />
        ))}
      </div>

      <Rule label="Фактология" />
      <div className="grid cols-2">
        <ChartCard title="Сырой классификатор тем" sub="до LLM-синтеза">
          <BarList data={byTopic} color={PALETTE.teal} />
        </ChartCard>
        <ChartCard title="Проверяющий × сырая тема" sub="по целевой витрине">
          <Heatmap rows={heatmap.rows} cols={heatmap.cols} cells={heatmap.cells} format={fmtInt} colorScale="warm" />
        </ChartCard>
      </div>

      <Rule label="Первоисточники" />
      <div className="grid cols-2">
        <DataTable
          title="Наиболее ценные комментарии"
          sub={`${actionable.length} записей · actionability ≥ 65%`}
          rows={actionable.slice().sort((a, b) => b.actionability_score - a.actionability_score).slice(0, 60)}
          searchKey="text"
          initialSort={{ key: "actionability_score", dir: "desc" }}
          columns={[
            { key: "operation_id", label: "DI", linkLike: true, render: (value) => <CellId value={value} onClick={openDrill} />, width: 70 },
            { key: "topic", label: "Тема" },
            { key: "auditor", label: "Проверяющий" },
            { key: "text", label: "Текст" },
            { key: "actionability_score", label: "Ценность", numeric: true, render: (value) => <CellBar value={value} max={1} format={fmtPct} /> },
          ]}
        />
        <DataTable
          title="Критичные комментарии"
          sub={`${critical.length} записей`}
          rows={critical}
          searchKey="text"
          columns={[
            { key: "operation_id", label: "DI", linkLike: true, render: (value) => <CellId value={value} onClick={openDrill} />, width: 70 },
            { key: "topic", label: "Тема" },
            { key: "auditor", label: "Проверяющий" },
            { key: "text", label: "Текст" },
            { key: "severity", label: "", render: () => <Pill tone="bad">критично</Pill> },
          ]}
        />
      </div>
    </div>
  );
}

function buildAuditorProfiles(filtered) {
  const allAuditors = uniq([
    ...filtered.factMeasurement.map((r) => r.auditor),
    ...filtered.comments.map((r) => r.auditor),
    ...filtered.customAction.map((r) => r.auditor),
  ]).filter(Boolean);
  return allAuditors.map((a) => {
    const meas = filtered.factMeasurement.filter((r) => r.auditor === a);
    const clean = meas.filter((r) => r.clean_measurement_flag === "Да");
    const custom = filtered.customAction.filter((r) => r.auditor === a);
    const cms = filtered.comments.filter((r) => r.auditor === a);
    const actionable = cms.filter((r) => r.actionability_score >= 0.65);
    const critical = cms.filter((r) => r.severity === "Критичная");
    const cleanRatio = meas.length ? clean.length / meas.length : 0;
    return {
      auditor: a,
      measurement_count: meas.length,
      clean_count: clean.length,
      clean_ratio: cleanRatio,
      custom_count: custom.length,
      comments_count: cms.length,
      actionable_count: actionable.length,
      critical_count: critical.length,
      summary:
        cleanRatio > 0.78 && critical.length === 0 ? "Дисциплинированный, мало критики." :
        cleanRatio > 0.7 ? "Стабильно, есть отдельные замечания." :
        critical.length > 3 ? "Много критики — проверить процесс." :
        cms.length === 0 ? "Без подробных комментариев." :
        "Замеры с замечаниями, требует внимания.",
    };
  }).sort((a, b) => b.measurement_count - a.measurement_count);
}

// ---------- 7. QUALITY ----------
function QualityPage({ filtered }) {
  const m = calcMetrics(filtered);
  const D = window.MOCK_DATA;
  const unmatched = filtered.customMatches.filter((r) => r.match_status === "Не сопоставлено");
  const noSelected = filtered.factMeasurement.filter((r) => r.has_selected_items === "Нет");
  const extra = filtered.factMeasurement.filter((r) => r.is_extra_repeat === "Да");

  const trustComponents = useMemoP2(() => {
    return Object.entries(D.kpi_summary.data_trust_components).map(([k, v]) => ({
      label: trustLabel(k),
      value: v,
    })).sort((a, b) => b.value - a.value);
  }, [D]);

  const severityCounts = useMemoP2(() => {
    return Array.from(groupBy(filtered.auditEvent, "severity").entries())
      .map(([label, rows]) => ({ label, value: rows.length, color: label === "Критично" ? PALETTE.red : label === "Внимание" ? PALETTE.amber : PALETTE.ink }))
      .sort((a, b) => b.value - a.value);
  }, [filtered]);

  return (
    <div className="page-enter" style={{ display: "grid", gap: 16 }}>
      <div className="grid cols-4">
        <KpiCard index={0} eyebrow="Индекс доверия" value={D.kpi_summary.overview.data_trust_score} format={fmtPct} delta={0.024}
          hint="Сводный показатель витрины" hintMono="trust_score" />
        <KpiCard index={1} eyebrow="Критичных событий" value={m.criticalAudit} format={fmtInt} delta={-0.18} deltaTone="up"
          hint="Техаудит · severity = critical" hintMono="critical" />
        <KpiCard index={2} eyebrow="Замеры без операций" value={noSelected.length} format={fmtInt}
          hint="Замер без выбранных шагов" hintMono="no_items" />
        <KpiCard index={3} eyebrow="Сверхплановые повторы" value={extra.length} format={fmtInt}
          hint="extra_repeat = true" hintMono="extra_repeat" />
      </div>

      <Rule label="Из чего складывается доверие" />
      <div className="grid cols-2">
        <ChartCard title="Компоненты индекса доверия" sub="0—100%">
          <BarList data={trustComponents} format={(v) => fmtPct(v)} color={PALETTE.green} />
        </ChartCard>
        <ChartCard title="Техаудит по критичности" sub="кол-во событий">
          <div style={{ paddingTop: 8 }}>
            <DonutChart data={severityCounts} sublabel="Событий" />
          </div>
        </ChartCard>
      </div>

      <Rule label="Контрольные проверки" />
      <div className="grid cols-2">
        <DataTable
          title="Контроль качества расчётов"
          sub={`${D.quality_checks.length} проверок`}
          rows={D.quality_checks}
          columns={[
            { key: "check", label: "Проверка" },
            { key: "status", label: "Статус", render: (v) => <Pill tone={v === "ok" ? "good" : v === "warn" ? "warn" : "bad"} dot={false}>{v.toUpperCase()}</Pill>, width: 100 },
            { key: "actual", label: "Факт", numeric: true, mono: true },
            { key: "expected", label: "Ожидание", numeric: true, mono: true },
          ]}
        />
        <DataTable
          title="Custom без сопоставления"
          sub={`${unmatched.length} строк`}
          rows={unmatched.slice(0, 30)}
          searchKey="custom_item_text"
          columns={[
            { key: "custom_item_text", label: "Custom" },
            { key: "parent_operation_id", label: "DI", mono: true, width: 70 },
            { key: "parent_stage", label: "Этап" },
            { key: "match_score", label: "Score", numeric: true, render: (v) => <CellBar value={v} max={1} format={fmtPct} tone="warn" /> },
          ]}
        />
      </div>

      <DataTable
        title="Ограничения и технические события"
        sub={`${filtered.auditEvent.length} записей`}
        rows={filtered.auditEvent}
        searchKey="description"
        initialSort={{ key: "severity", dir: "asc" }}
        expandable={(row) => (
          <div className="expand-content">
            <div className="col"><div className="lbl">Тип</div><div className="val">{row.audit_type}</div><p>{row.severity}</p></div>
            <div className="col"><div className="lbl">Объект</div><div className="val">{row.object_type}</div><p>{row.operation_id}</p></div>
            <div className="col"><div className="lbl">Замер</div><div className="val">{row.measurement_id}</div></div>
            <div className="col"><div className="lbl">Действие</div><div className="val" style={{ fontSize: 12 }}>{row.recommended_action}</div></div>
          </div>
        )}
        columns={[
          { key: "audit_type", label: "Тип" },
          { key: "severity", label: "Критичность", render: (v) => <Pill tone={v === "Критично" ? "bad" : v === "Внимание" ? "warn" : "info"} dot={false}>{v}</Pill>, width: 130 },
          { key: "object_type", label: "Объект", width: 130 },
          { key: "operation_id", label: "DI", mono: true, width: 70 },
          { key: "measurement_id", label: "Замер", mono: true, width: 100 },
          { key: "description", label: "Описание" },
          { key: "recommended_action", label: "Рекомендация" },
        ]}
      />
    </div>
  );
}

function trustLabel(key) {
  const m = {
    coverage: "Покрытие плана",
    clean: "Чистые замеры",
    reference_integrity: "Целостность ссылок",
    norms: "Заполненность нормативов",
    audit: "Техаудит без критики",
    custom_match: "Сопоставление custom",
  };
  return m[key] || key;
}

// ---------- PDF SUMMARY ----------
function findSummarySlice(name) {
  const rows = window.MOCK_DATA.plan_fact_summary || [];
  return rows.find((row) => row.analysis_slice === name) || {};
}

function buildPdfSummaryModel(filtered) {
  const D = window.MOCK_DATA;
  const clean = findSummarySlice("clean_comparable");
  const custom = findSummarySlice("custom_or_unweighted");
  const all = findSummarySlice("all_comparable");
  const overview = calcMetrics(filtered);
  const stageOrder = ["ФЛ", "ПИ", "КОД", "ДОП"];
  const goalOrder = ["ДДУ", "ГЖ", "ИЖС"];
  const goalRows = dimensionTime(filtered, "credit_goal_label");
  const stageRows = dimensionTime(filtered, "stage");
  const timePivot = pivotTimeTable(filtered);
  const timePivotCellCount = Object.values(timePivot.cells || {}).filter((value) => value != null).length;

  const moveMap = new Map();
  for (const row of filtered.customAction || []) {
    const from = row.matched_stage || "Не сопоставлено";
    const to = row.stage || row.parent_stage || "Не указано";
    const key = `${from}|${to}`;
    const prev = moveMap.get(key) || { from, to, count: 0, minutes: 0 };
    prev.count += 1;
    prev.minutes += Number(row.duration_min) || 0;
    moveMap.set(key, prev);
  }
  const stageMoves = Array.from(moveMap.values())
    .sort((a, b) => b.count - a.count || b.minutes - a.minutes)
    .slice(0, 10);

  const matchedCustom = filtered.customAction.filter((row) => row.match_status !== "Не сопоставлено");
  const unmatchedCustom = filtered.customAction.filter((row) => row.match_status === "Не сопоставлено");
  const customByGoal = Array.from(groupBy(filtered.customAction, "credit_goal_label").entries())
    .map(([label, rows]) => ({ label, value: rows.length }))
    .filter((row) => row.label)
    .sort((a, b) => b.value - a.value);
  const customByStage = Array.from(groupBy(filtered.customAction, "stage").entries())
    .map(([label, rows]) => ({ label, value: rows.length }))
    .filter((row) => row.label)
    .sort((a, b) => b.value - a.value);
  const customByAuditor = Array.from(groupBy(filtered.customAction, "auditor").entries())
    .map(([label, rows]) => ({ label, value: rows.length }))
    .filter((row) => row.label)
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);
  const customMatrix = {
    rows: goalOrder.filter((goal) => filtered.customAction.some((row) => row.credit_goal_label === goal)),
    cols: stageOrder.filter((stage) => filtered.customAction.some((row) => row.stage === stage)),
    cells: [],
  };
  for (const goal of customMatrix.rows) {
    for (const stage of customMatrix.cols) {
      const value = filtered.customAction.filter((row) => row.credit_goal_label === goal && row.stage === stage).length;
      if (value) customMatrix.cells.push({ row: goal, col: stage, value });
    }
  }

  const processFeedback = D.process_feedback_synthesis || {};
  const auditors = (D.auditor_structured_profiles || [])
    .slice()
    .sort((a, b) => (b.comment_count || 0) - (a.comment_count || 0));
  const stageFeedback = (processFeedback.by_stage || [])
    .slice()
    .sort((a, b) => (b.comment_count || 0) - (a.comment_count || 0));
  const goalFeedback = (processFeedback.by_credit_goal || [])
    .slice()
    .sort((a, b) => (b.comment_count || 0) - (a.comment_count || 0));
  const labelMap = Object.fromEntries((D.operations || []).map((op) => [op.operation_id, op.operation_title]));
  const maxDeviationGoal = goalRows.slice().sort((a, b) => Math.abs(b.ratio) - Math.abs(a.ratio))[0] || null;
  const maxDeviationStage = stageRows.slice().sort((a, b) => Math.abs(b.ratio) - Math.abs(a.ratio))[0] || null;

  return {
    overview,
    clean,
    custom,
    all,
    stageRows,
    goalRows,
    timePivot,
    timePivotCellCount,
    stageMoves,
    customByGoal,
    customByStage,
    customByAuditor,
    customMatrix,
    auditors,
    stageFeedback,
    goalFeedback,
    labelMap,
    maxDeviationGoal,
    maxDeviationStage,
    customTotal: filtered.customAction.length,
    matchedCustom: matchedCustom.length,
    unmatchedCustom: unmatchedCustom.length,
    cleanDeltaPct: clean.observed_ratio != null ? clean.observed_ratio - 1 : null,
    allDeltaPct: all.observed_ratio != null ? all.observed_ratio - 1 : null,
    customDeltaPct: custom.observed_ratio != null ? custom.observed_ratio - 1 : null,
    customDeltaMin: custom.observed_variance_min ?? ((custom.fact_minutes || 0) - (custom.observed_norm_minutes || 0)),
  };
}

function SummaryMetric({ label, value, sub }) {
  return (
    <div className="pdf-metric">
      <div className="pdf-metric-label">{label}</div>
      <div className="pdf-metric-value">{value}</div>
      {sub && <div className="pdf-metric-sub">{sub}</div>}
    </div>
  );
}

function SummarySection({ number, title, children }) {
  return (
    <section className="pdf-section">
      <div className="pdf-section-num">{number}</div>
      <div>
        <h2>{title}</h2>
        <div className="pdf-section-body">{children}</div>
      </div>
    </section>
  );
}

function SummaryPlanFactBars({ fact, norm }) {
  const max = Math.max(fact || 0, norm || 0, 1);
  const rows = [
    { label: "Расчет ЕСЦ / норматив", value: norm, color: "#9ccbab" },
    { label: "Фактические замеры", value: fact, color: PALETTE.green },
  ];
  return (
    <div className="pdf-chart">
      <div className="pdf-chart-title">Факт vs норматив по времени</div>
      {rows.map((row) => (
        <div className="pdf-bar-row" key={row.label}>
          <span>{row.label}</span>
          <div className="pdf-bar-track">
            <i style={{ width: `${(row.value / max) * 100}%`, background: row.color }} />
          </div>
          <b>{fmtNum(row.value, 1)} мин</b>
        </div>
      ))}
    </div>
  );
}

function SummaryStageChart({ rows }) {
  const max = Math.max(...rows.map((row) => Math.abs(row.deltaPct || 0)), 0.01);
  return (
    <div className="pdf-chart">
      <div className="pdf-chart-title">Отклонение по этапам</div>
      <div className="pdf-stage-chart">
        {rows.map((row) => {
          const width = Math.max(4, Math.abs(row.deltaPct || 0) / max * 50);
          return (
            <div className="pdf-stage-row" key={row.stage || row.label}>
              <span className="stage">{row.stage || row.label}</span>
              <span className="fact">{fmtInt(row.rows)}</span>
              <div className="axis">
                <i
                  className={(row.deltaPct || 0) >= 0 ? "plus" : "minus"}
                  style={(row.deltaPct || 0) >= 0 ? { left: "50%", width: `${width}%` } : { right: "50%", width: `${width}%` }}
                />
              </div>
              <span className="delta">{fmtSignedPct(row.deltaPct || 0, 1)}</span>
            </div>
          );
        })}
      </div>
      <div className="pdf-chart-note">Отклонение рассчитано по сопоставимым замерам: факт / норматив - 1.</div>
    </div>
  );
}

function SummaryDeviationBars({ title, rows }) {
  const max = Math.max(...rows.map((row) => Math.abs(row.deltaPct || 0)), 0.01);
  return (
    <div className="pdf-chart">
      <div className="pdf-chart-title">{title}</div>
      <div className="pdf-stage-chart">
        {rows.map((row) => {
          const width = Math.max(4, Math.abs(row.deltaPct || 0) / max * 50);
          return (
            <div className="pdf-stage-row" key={row.label}>
              <span className="stage">{row.label}</span>
              <span className="fact">{fmtInt(row.rows)}</span>
              <div className="axis">
                <i
                  className={(row.deltaPct || 0) >= 0 ? "plus" : "minus"}
                  style={(row.deltaPct || 0) >= 0 ? { left: "50%", width: `${width}%` } : { right: "50%", width: `${width}%` }}
                />
              </div>
              <span className="delta">{fmtSignedPct(row.deltaPct || 0, 1)}</span>
            </div>
          );
        })}
      </div>
      <div className="pdf-chart-note">Второй столбец - количество сопоставимых замеров в группе.</div>
    </div>
  );
}

function SummaryDeviationMatrix({ rows, cols, cells }) {
  const max = Math.max(...cells.map((cell) => Math.abs(cell.value || 0)), 0.01);
  const cellMap = new Map(cells.map((cell) => [`${cell.row}|${cell.col}`, cell]));
  const bgFor = (value) => {
    if (value == null) return "var(--panel-2)";
    const alpha = 0.12 + 0.46 * Math.abs(value) / max;
    return value >= 0 ? `rgba(47,138,95,${alpha})` : `rgba(156,203,171,${alpha})`;
  };
  return (
    <div className="pdf-chart">
      <div className="pdf-chart-title">Цель × этап: отклонение от норматива</div>
      <table className="pdf-matrix">
        <thead>
          <tr>
            <th></th>
            {cols.map((col) => <th key={col}>{col}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row}>
              <th>{row}</th>
              {cols.map((col) => {
                const cell = cellMap.get(`${row}|${col}`);
                return (
                  <td key={col} style={{ background: bgFor(cell?.value) }}>
                    {cell ? fmtSignedPct(cell.value, 0) : "—"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SummaryMiniBarList({ title, rows, valueLabel = "операций" }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <div className="pdf-chart">
      <div className="pdf-chart-title">{title}</div>
      <div className="pdf-mini-bars">
        {rows.map((row) => (
          <div className="pdf-mini-bar-row" key={row.label}>
            <span>{row.label || "Не указано"}</span>
            <div className="pdf-bar-track">
              <i style={{ width: `${(row.value / max) * 100}%`, background: PALETTE.green }} />
            </div>
            <b>{fmtInt(row.value)}</b>
          </div>
        ))}
      </div>
      <div className="pdf-chart-note">Показатель: {valueLabel}.</div>
    </div>
  );
}

function SummaryCountMatrix({ title, rows, cols, cells }) {
  const max = Math.max(...cells.map((cell) => cell.value), 1);
  const cellMap = new Map(cells.map((cell) => [`${cell.row}|${cell.col}`, cell.value]));
  return (
    <div className="pdf-chart">
      <div className="pdf-chart-title">{title}</div>
      <table className="pdf-matrix">
        <thead>
          <tr>
            <th></th>
            {cols.map((col) => <th key={col}>{col}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row}>
              <th>{row}</th>
              {cols.map((col) => {
                const value = cellMap.get(`${row}|${col}`) || 0;
                return (
                  <td key={col} style={{ background: value ? `rgba(47,138,95,${0.1 + 0.42 * value / max})` : "var(--panel-2)" }}>
                    {value || "—"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SummaryStatList({ items }) {
  return (
    <div className="pdf-stat-list">
      {items.map((item) => (
        <div className="pdf-stat-item" key={item.label}>
          <span>{item.label}</span>
          <b>{item.value}</b>
        </div>
      ))}
    </div>
  );
}

function SummaryCommentSignals({ auditors, stages, goals }) {
  const visibleAuditors = auditors.filter((profile) => !["Сотрудник ЕСЦ", "Сотрудник ЕСЦ 2"].includes(profile.auditor));
  return (
    <div className="pdf-comment-grid">
      <div className="pdf-chart">
        <div className="pdf-chart-title">Проверяющие: ключевые сигналы</div>
        <div className="pdf-comment-list">
          {visibleAuditors.map((profile) => (
            <div className="pdf-comment-item" key={profile.auditor}>
              <b>{profile.auditor} · {fmtInt(profile.comment_count)}</b>
              <p>{profile.profile_summary}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="pdf-chart">
        <div className="pdf-chart-title">Этапы и цели кредита</div>
        <div className="pdf-comment-list compact">
          {stages.slice(0, 3).map((item) => (
            <div className="pdf-comment-item" key={`stage-${item.stage}`}>
              <b>{item.stage} · {fmtInt(item.comment_count)}</b>
              <p>{item.feedback_summary}</p>
            </div>
          ))}
          {goals.slice(0, 3).map((item) => (
            <div className="pdf-comment-item" key={`goal-${item.credit_goal_label}`}>
              <b>{item.credit_goal_label} · {fmtInt(item.comment_count)}</b>
              <p>{item.feedback_summary}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SummaryMoveTable({ rows }) {
  return (
    <div className="pdf-chart">
      <div className="pdf-chart-title">Переток этапов и операций</div>
      <table className="pdf-table">
        <thead>
          <tr>
            <th>В расчетной модели</th>
            <th>В фактической логике</th>
            <th>Кол-во</th>
            <th>Минуты</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.from}-${row.to}-${index}`}>
              <td>{row.from}</td>
              <td>{row.to}</td>
              <td>{fmtInt(row.count)}</td>
              <td>{fmtNum(row.minutes, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PdfSummaryPage({ filtered }) {
  const report = useMemoP2(() => buildPdfSummaryModel(filtered), [filtered]);
  const cleanDeltaRounded = report.cleanDeltaPct == null ? null : Math.round(report.cleanDeltaPct * 100);
  const cleanRatioText = report.cleanDeltaPct == null ? "н/д" : fmtSignedPct(report.cleanDeltaPct, 1);
  const topCustomGoal = report.customByGoal[0];
  const topCustomStage = report.customByStage[0];
  const topCustomAuditor = report.customByAuditor[0];
  const topMove = report.stageMoves.find((move) => move.from !== move.to) || report.stageMoves[0];

  return (
    <article className="pdf-summary">
      <header className="pdf-cover">
        <div>
          <div className="pdf-kicker">DI план-факт · summary draft</div>
          <h1>Саммари по результатам замеров процесса</h1>
        </div>
        <div className="pdf-stamp">v1</div>
      </header>

      <div className="pdf-metrics">
        <SummaryMetric label="Факт к нормативу по времени" value={cleanRatioText} sub={`округленно ${cleanDeltaRounded == null ? "н/д" : `${cleanDeltaRounded > 0 ? "+" : ""}${cleanDeltaRounded}%`}`} />
        <SummaryMetric label="Выполнение плана" value={fmtPct(report.overview.completion)} sub={`${fmtInt(report.overview.coveredSlots)} из ${fmtInt(report.overview.plannedSlots)} слотов`} />
        <SummaryMetric label="Остаток" value={fmtInt(report.overview.remainingSlots)} sub="незакрытые плановые слоты" />
        <SummaryMetric label="Добавленные проверяющими операции" value={fmtInt(report.customTotal)} sub={`${fmtInt(report.matchedCustom)} сопост. · ${fmtInt(report.unmatchedCustom)} к разбору`} />
      </div>

      <SummarySection number="1" title="Ключевой вывод">
        <p>
          Фактические замеры подтвердили, что суммарное время процесса в целом сопоставимо с расчетами ЕСЦ.
          По чистым сопоставимым замерам фактическое время выше расчетного на <b>{cleanRatioText}</b>
          {cleanDeltaRounded != null && <> (округленно <b>{cleanDeltaRounded > 0 ? "+" : ""}{cleanDeltaRounded}%</b>)</>}.
        </p>
        <p>
          При этом основной сигнал находится не только в совокупной трудоемкости, а в структуре этапов,
          последовательности выполнения и распределении операций между расчетной и фактической логикой процесса.
        </p>
        <SummaryPlanFactBars fact={report.clean.fact_minutes || 0} norm={report.clean.observed_norm_minutes || 0} />
      </SummarySection>

      <SummarySection number="2" title="Что выявлено при сопоставлении с моделью численности">
        <p>
          На верхнем уровне модель численности сопоставима с фактическими замерами, но распределение отклонений
          неоднородно. Различия проявляются по целям кредита, по этапам и особенно на пересечении цели и этапа.
        </p>
        <p>
          Поэтому управленческий фокус смещается с вопроса "хватает ли общего норматива" на вопрос
          "где именно модель распределяет трудозатраты иначе, чем они возникают в фактической работе".
        </p>
        <SummaryStatList
          items={[
            { label: "Макс. отклонение по цели", value: report.maxDeviationGoal ? `${report.maxDeviationGoal.label} · ${fmtSignedPct(report.maxDeviationGoal.ratio, 1)}` : "н/д" },
            { label: "Макс. отклонение по этапу", value: report.maxDeviationStage ? `${report.maxDeviationStage.label} · ${fmtSignedPct(report.maxDeviationStage.ratio, 1)}` : "н/д" },
            { label: "Срезов цель × этап", value: `${fmtInt(report.timePivotCellCount)}` },
          ]}
        />
        <div className="pdf-two-col">
          <div className="pdf-chart pdf-dashboard-chart">
            <div className="pdf-chart-title">Отклонение по целям кредита</div>
            <BarList data={report.goalRows.map((row) => ({ label: row.label, value: row.ratio }))} format={fmtSignedPct} signed colorBySign />
          </div>
          <div className="pdf-chart pdf-dashboard-chart">
            <div className="pdf-chart-title">Отклонение по этапам</div>
            <BarList data={report.stageRows.map((row) => ({ label: row.label, value: row.ratio }))} format={fmtSignedPct} signed colorBySign />
          </div>
        </div>
        <div className="pdf-chart pdf-dashboard-chart">
          <div className="pdf-chart-title">Цель × этап: отклонение от норматива</div>
          <TimeMatrix goals={report.timePivot.goals} stages={report.timePivot.stages} cells={report.timePivot.cells} />
        </div>
      </SummarySection>

      <div className="pdf-page-break" />

      <SummarySection number="3" title="Операции, добавленные проверяющими">
        <p>
          Дополнительные операции показывают, где фактическая логика работы не полностью совпадает с расчетной
          декомпозицией. Наиболее важен не сам факт добавления, а место, куда проверяющие отнесли действие,
          и его связь с канонической DI-группой.
        </p>
        <SummaryStatList
          items={[
            { label: "Всего добавлено", value: `${fmtInt(report.customTotal)} операций` },
            { label: "Топ цель кредита", value: topCustomGoal ? `${topCustomGoal.label} · ${fmtInt(topCustomGoal.value)}` : "н/д" },
            { label: "Топ этап", value: topCustomStage ? `${topCustomStage.label} · ${fmtInt(topCustomStage.value)}` : "н/д" },
            { label: "Топ проверяющий", value: topCustomAuditor ? `${topCustomAuditor.label} · ${fmtInt(topCustomAuditor.value)}` : "н/д" },
            { label: "Крупнейший переток", value: topMove ? `${topMove.from} → ${topMove.to} · ${fmtInt(topMove.count)}` : "н/д" },
          ]}
        />
        <div className="pdf-chart pdf-sankey-card">
          <div className="pdf-chart-title">Канонич. DI-группа → место добавления</div>
          <Sankey items={filtered.customAction} height={760} labelMap={report.labelMap} limit={6} />
        </div>
        <div className="pdf-two-col">
          <SummaryMiniBarList title="Цели кредита" rows={report.customByGoal} />
          <SummaryMiniBarList title="Этапы" rows={report.customByStage} />
        </div>
        <div className="pdf-two-col">
          <SummaryCountMatrix title="Матрица: цели кредита × этап" rows={report.customMatrix.rows} cols={report.customMatrix.cols} cells={report.customMatrix.cells} />
          <SummaryMiniBarList title="Проверяющие · top-10" rows={report.customByAuditor} />
        </div>
      </SummarySection>

      <SummarySection number="4" title="Комментарии и качественные сигналы">
        <p>
          Комментарии проверяющих дополняют количественную картину: они показывают не только факт отклонения,
          но и возможную причину - документы, коммуникации, интерфейсы, справочник операций или методологию.
        </p>
        <p>
          В саммари вынесены ключевые сигналы по проверяющим, этапам и целям кредита. Детализация по отдельным
          DI-группам остается в интерактивном дашборде и в этот PDF не включается.
        </p>
        <SummaryCommentSignals auditors={report.auditors} stages={report.stageFeedback} goals={report.goalFeedback} />
      </SummarySection>

      <SummarySection number="5" title="Управленческий вывод">
        <p>
          Основная зона внимания - синхронизация модели численности с фактической логикой выполнения операций.
          Текущий шаблон фиксирует вывод на уровне гипотезы, которую можно уточнить после финальной ручной сверки.
        </p>
        <ol className="pdf-next-steps">
          <li>Зафиксировать фактическую последовательность этапов процесса.</li>
          <li>Синхронизировать модель численности с фактической логикой выполнения операций.</li>
          <li>Уточнить распределение операций по этапам.</li>
          <li>Использовать обновленную модель как основу для расчета численности, нормирования и оптимизации.</li>
        </ol>
      </SummarySection>
    </article>
  );
}

// ---------- 8. DRILL ----------
function DrillPage({ filtered, drillOp, setDrillOp }) {
  const D = window.MOCK_DATA;
  const operations = uniq(filtered.planGroup.map((r) => r.operation_id)).sort();
  const opId = drillOp && operations.includes(drillOp) ? drillOp : operations[0];
  const planRows = filtered.planGroup.filter((r) => r.operation_id === opId);
  const facts = filtered.factMeasurement.filter((r) => r.operation_id === opId);
  const cleanFacts = facts.filter((r) => r.clean_measurement_flag === "Да");
  const custom = filtered.customAction.filter((r) => r.parent_operation_id === opId || r.matched_operation_id === opId);
  const remaining = filtered.remainingSlot.filter((r) => r.operation_id === opId);
  const comments = filtered.comments.filter((r) => r.operation_id === opId);
  const first = planRows[0] || facts[0];
  const title = first ? `${opId} · ${first.operation_title}` : opId;
  const planned = sumBy(planRows, "planned_slots");
  const covered = sumBy(planRows, "covered_slots");

  return (
    <div className="page-enter" style={{ display: "grid", gap: 16 }}>
      <div className="card muted" style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 16, alignItems: "center" }}>
        <div>
          <div className="card-eyebrow" style={{ marginBottom: 6 }}>Выберите DI-группу</div>
          <select
            value={opId}
            onChange={(e) => setDrillOp(e.target.value)}
            style={{
              width: "100%",
              padding: "10px 12px",
              border: "1px solid var(--line)",
              borderRadius: "var(--radius)",
              background: "var(--panel)",
              fontFamily: "var(--font-mono)",
              fontSize: 13,
              color: "var(--ink)",
            }}
          >
            {operations.map((id) => {
              const r = D.plan_group.find((p) => p.operation_id === id);
              return <option key={id} value={id}>{id} · {r?.operation_title || ""}</option>;
            })}
          </select>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <Pill tone="info" dot={false}>{first?.stage}</Pill>
          <Pill tone="violet" dot={false}>{first?.process_block}</Pill>
        </div>
      </div>

      <div className="grid cols-4">
        <KpiCard index={0} eyebrow="План" value={planned} format={fmtInt} hint={`${fmtInt(covered)} закрыто`} hintMono="planned" />
        <KpiCard index={1} eyebrow="Остаток" value={sumBy(planRows, "remaining_slots")} format={fmtInt} hint="К дозамеру" hintMono="remaining" />
        <KpiCard index={2} eyebrow="Замеров" value={facts.length} format={fmtInt} hint={`${fmtInt(cleanFacts.length)} чистых`} hintMono="measurements" />
        <KpiCard index={3} eyebrow="Custom" value={custom.length} format={fmtInt} hint="Связанные действия" hintMono="related" />
      </div>

      <ChartCard title={title} sub="Карточка DI-группы">
        <ol className="rec-list">
          {drillRecs(planRows, facts, custom, comments, remaining).map((rec, i) => (
            <li key={i} className={`fade-in d${i + 1}`}>
              <span className="num">{String(i + 1).padStart(2, "0")}</span>
              <div className="body" dangerouslySetInnerHTML={{ __html: rec.body }} />
              {rec.tone && <Pill tone={rec.tone}>{rec.tag}</Pill>}
            </li>
          ))}
        </ol>
      </ChartCard>

      <div className="grid cols-2">
        <DataTable
          title="Фактические замеры"
          sub={`${facts.length} записей`}
          rows={facts}
          searchKey="auditor"
          expandable={(row) => (
            <div className="expand-content">
              <div className="col"><div className="lbl">Замер</div><div className="val">{row.measurement_id}</div><p>{row.measurement_date} · {row.auditor}</p></div>
              <div className="col"><div className="lbl">Факт / Норматив</div><div className="val">{fmtNum(row.duration_min)} / {fmtNum(row.group_norm_minutes)}</div><p>отнош. {fmtPct(row.fact_to_group_norm_ratio)}</p></div>
              <div className="col"><div className="lbl">Чистый</div><div className="val">{row.clean_measurement_flag}</div><p>{row.reason_not_clean || "—"}</p></div>
              <div className="col"><div className="lbl">Сотрудник</div><div className="val">{row.employee}</div><p>{row.credit_goal_label}</p></div>
            </div>
          )}
          columns={[
            { key: "measurement_id", label: "ID", mono: true, width: 90 },
            { key: "measurement_date", label: "Дата", mono: true, width: 110 },
            { key: "auditor", label: "Проверяющий" },
            { key: "duration_min", label: "Факт", numeric: true, render: (v) => fmtNum(v, 0) },
            { key: "fact_to_group_norm_ratio", label: "Ф/Н", numeric: true, render: (v) => <CellDelta value={v - 1} /> },
            { key: "clean_measurement_flag", label: "Чист.", render: (v) => v === "Да" ? <Pill tone="good" dot={false}>да</Pill> : <Pill tone="warn" dot={false}>нет</Pill> },
          ]}
        />
        <DataTable
          title="Custom вокруг группы"
          sub={`${custom.length} записей`}
          rows={custom}
          searchKey="custom_item_text"
          columns={[
            { key: "custom_type", label: "Тип" },
            { key: "custom_item_text", label: "Текст" },
            { key: "auditor", label: "Проверяющий" },
            { key: "match_status", label: "Сопост.", render: (v) => <Pill tone={v === "Надёжное" ? "good" : v === "Условное" ? "warn" : "bad"} dot={false}>{v}</Pill> },
            { key: "match_score", label: "Score", numeric: true, render: (v) => fmtPct(v) },
          ]}
        />
      </div>

      <div className="grid cols-2">
        <DataTable
          title="Остаток к дозамеру"
          sub={`${remaining.length} строк`}
          rows={remaining}
          columns={[
            { key: "master_task_key", label: "Slot", mono: true, width: 160 },
            { key: "credit_goal_label", label: "Цель" },
            { key: "planned_minutes", label: "Мин.", numeric: true, render: (v) => fmtNum(v, 0) },
            { key: "tail_assignee", label: "Ответственный" },
            { key: "priority", label: "Приоритет", render: (v) => <Pill tone={v === "Высокий" ? "bad" : v === "Средний" ? "warn" : "info"} dot={false}>{v}</Pill> },
          ]}
        />
        <DataTable
          title="Комментарии по DI"
          sub={`${comments.length} записей`}
          rows={comments}
          searchKey="text"
          columns={[
            { key: "topic", label: "Тема" },
            { key: "auditor", label: "Проверяющий" },
            { key: "severity", label: "", render: (v) => <Pill tone={v === "Критичная" ? "bad" : v === "Замечание" ? "warn" : "info"} dot={false}>{v}</Pill> },
            { key: "actionability_score", label: "Ценность", numeric: true, render: (v) => fmtPct(v) },
            { key: "text", label: "Текст" },
          ]}
        />
      </div>
    </div>
  );
}

function drillRecs(planRows, facts, custom, comments, remaining) {
  const out = [];
  const planned = sumBy(planRows, "planned_slots");
  const covered = sumBy(planRows, "covered_slots");
  const remainN = sumBy(planRows, "remaining_slots");
  const ratios = facts.map((r) => r.fact_to_group_norm_ratio).filter((v) => v != null);
  const med = median(ratios);
  const unmatched = custom.filter((c) => c.match_status === "Не сопоставлено").length;
  const critical = comments.filter((c) => c.severity === "Критичная").length;

  if (planned && covered / planned < 0.75) {
    out.push({ body: `<b>План выполнен на ${fmtPct(covered / planned)}</b> — критично ниже целевого 75%. Сфокусироваться на закрытии ${remainN} слотов.`, tone: "bad", tag: "критично" });
  } else if (planned) {
    out.push({ body: `План выполнен на <b>${fmtPct(covered / planned)}</b>. Остаток ${remainN} слотов — допустимо.`, tone: "good", tag: "норма" });
  }
  if (med != null && med > 1.25) {
    out.push({ body: `Медианное отклонение факт/норматив — <b>${fmtSignedPct(med - 1)}</b>. Высока вероятность устаревшего норматива.`, tone: "warn", tag: "норматив" });
  }
  if (unmatched > 0) {
    out.push({ body: `${unmatched} custom-операций не сопоставлено — проверить кандидатов на новый шаг внутри DI.`, tone: "warn", tag: "custom" });
  }
  if (critical > 0) {
    out.push({ body: `${critical} критичных комментариев — изучить тексты в таблице ниже.`, tone: "bad", tag: "комментарии" });
  }
  if (out.length === 0) {
    out.push({ body: "По группе нет существенных отклонений. Продолжить мониторинг.", tone: "good", tag: "ok" });
  }
  return out;
}

Object.assign(window, { CustomPage, CommentsPage, QualityPage, DrillPage, PdfSummaryPage });
