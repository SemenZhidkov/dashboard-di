// Main app shell: sidebar nav, filters, page routing, drill panel, tweaks.

const { useState: useStateA, useEffect: useEffectA, useMemo: useMemoA } = React;

const PAGES = [
  { id: "overview", num: "01", label: "Обзор", lede: "", section: "Сводка" },
  { id: "plan", num: "02", label: "Выполнение плана", lede: "Слотовое выполнение, остаток и нормативное покрытие по целям, этапам, процессам и DI-группам.", section: "Сводка" },
  { id: "time", num: "03", label: "Переоценка времени", lede: "Проверка адекватности нормативов: факт против норматива, распределения длительности и рейтинги отклонений.", section: "Анализ" },
  { id: "custom", num: "04", label: "Операции добавленные проверяющими", lede: "Дополнительные операции, добавленные проверяющими: разбивка по целям, этапам и сопоставление с типовыми.", section: "Анализ" },
  { id: "comments", num: "05", label: "Комментарии", lede: "Портреты проверяющих, процессная обратная связь и первоисточники комментариев.", section: "Контроль" },
  { id: "pdf-summary", num: "PDF", label: "PDF summary", lede: "Управленческое саммари по итогам замеров.", section: "Отчет", hidden: true },
];


const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "radius": 6,
  "density": "cosy"
}/*EDITMODE-END*/;

function App() {
  const [boot, setBoot] = useStateA(() => ({
    status: window.MOCK_DATA ? "ready" : "loading",
    error: null,
  }));

  useEffectA(() => {
    if (window.MOCK_DATA) {
      setBoot({ status: "ready", error: null });
      return;
    }
    let cancelled = false;
    window.loadDashboardData()
      .then(() => {
        if (!cancelled) setBoot({ status: "ready", error: null });
      })
      .catch((error) => {
        if (!cancelled) setBoot({ status: "error", error });
      });
    return () => { cancelled = true; };
  }, []);

  if (boot.status === "loading") {
    return (
      <div className="boot">
        <div className="boot-rule"></div>
        <div className="boot-title">DI · ПЛАН — ФАКТ</div>
        <div className="boot-sub">Загружаю реальные JSON-витрины</div>
      </div>
    );
  }

  if (boot.status === "error") {
    return (
      <div className="boot">
        <div className="boot-rule"></div>
        <div className="boot-title">Ошибка загрузки</div>
        <div className="boot-sub">{boot.error?.message || "Не удалось прочитать public/data"}</div>
      </div>
    );
  }

  return <DashboardApp />;
}

function DashboardApp() {
  const [page, setPage] = useStateA(() => {
    const queryPage = new URLSearchParams(window.location.search).get("page");
    const savedPage = localStorage.getItem("di-page");
    const initialPage = queryPage || savedPage || "overview";
    return PAGES.some((item) => item.id === initialPage) ? initialPage : "overview";
  });
  const [drill, setDrill] = useStateA(null);
  const [tweaks, setTweak] = useTweaks(TWEAK_DEFAULTS);

  useEffectA(() => {
    const current = PAGES.find((item) => item.id === page);
    if (!current?.hidden) localStorage.setItem("di-page", page);
  }, [page]);
  useEffectA(() => {
    document.body.setAttribute("data-page", page);
    document.body.setAttribute("data-density", tweaks.density || "cosy");
    document.documentElement.style.setProperty("--radius", `${tweaks.radius}px`);
    document.documentElement.style.setProperty("--radius-sm", `${Math.max(2, tweaks.radius - 2)}px`);
    document.documentElement.style.setProperty("--radius-lg", `${tweaks.radius + 4}px`);
  }, [page, tweaks.density, tweaks.radius]);

  const filtered = useMemoA(() => getFilteredAll({}), []);
  const currentPage = PAGES.find((p) => p.id === page) || PAGES[0];

  return (
    <div className="app">
      <Sidebar page={page} setPage={setPage} />
      <main className="content">
        <PageHeader page={currentPage} />
        <PageBody page={page} filtered={filtered} openDrill={(id) => setDrill(id)} />
      </main>

      {drill && (
        <DrillPanel
          operationId={drill}
          filtered={filtered}
          onClose={() => setDrill(null)}
          onExpand={() => setDrill(null)}
        />
      )}

      <TweaksPanel title="Tweaks">
        <TweakSection label="Внешний вид">
          <TweakRadio
            label="Плотность"
            value={tweaks.density}
            onChange={(v) => setTweak("density", v)}
            options={[
              { value: "compact", label: "Compact" },
              { value: "cosy", label: "Cosy" },
              { value: "comfortable", label: "Comfortable" },
            ]}
          />
          <TweakSlider label="Радиус скругления" value={tweaks.radius} min={0} max={16} step={1} onChange={(v) => setTweak("radius", v)} unit="px" />
        </TweakSection>
      </TweaksPanel>
    </div>
  );
}

// ---------- Sidebar ----------
function Sidebar({ page, setPage }) {
  const sections = useMemoA(() => {
    const m = new Map();
    for (const p of PAGES.filter((item) => !item.hidden)) {
      if (!m.has(p.section)) m.set(p.section, []);
      m.get(p.section).push(p);
    }
    return Array.from(m.entries());
  }, []);

  return (
    <aside className="sidebar">
      <div className="masthead">
        <h1 className="masthead-title">DI <em>план — факт</em></h1>
      </div>
      <nav className="nav">
        {sections.map(([section, items]) => (
          <React.Fragment key={section}>
            <div className="nav-label">{section}</div>
            {items.map((p) => (
              <button
                key={p.id}
                className={`nav-item ${page === p.id ? "active" : ""}`}
                onClick={() => setPage(p.id)}
              >
                <span className="num">{p.num}</span>
                <span>{p.label}</span>
              </button>
            ))}
          </React.Fragment>
        ))}
      </nav>
    </aside>
  );
}

// ---------- Page header ----------
function PageHeader({ page }) {
  return (
    <header className="page-head">
      <div>
        <div className="page-eyebrow">
          <span className="dot" />
          <span>{page.section}</span>
          <span>·</span>
          <span>Стр. {page.num}</span>
        </div>
        <h1 className="page-title">{page.label}</h1>
        <p className="page-lede">{page.lede}</p>
      </div>
    </header>
  );
}

// ---------- Page body ----------
function PageBody({ page, filtered, openDrill }) {
  switch (page) {
    case "overview": return <OverviewPage filtered={filtered} openDrill={openDrill} />;
    case "plan": return <PlanPage filtered={filtered} openDrill={openDrill} />;
    case "time": return <TimePage filtered={filtered} openDrill={openDrill} />;
    case "custom": return <CustomPage filtered={filtered} openDrill={openDrill} />;
    case "comments": return <CommentsPage filtered={filtered} openDrill={openDrill} />;
    case "pdf-summary": return <PdfSummaryPage filtered={filtered} />;
    default: return null;
  }
}

// ---------- Drill slide-over ----------
function DrillPanel({ operationId, filtered, onClose, onExpand }) {
  const D = window.MOCK_DATA;
  const planRows = filtered.planGroup.filter((r) => r.operation_id === operationId);
  // Берём все замеры напрямую (без глобальных фильтров) — иначе при активных фильтрах список пустеет
  const facts = (D.fact_measurement || [])
    .filter((r) => r.operation_id === operationId)
    .sort((a, b) => (b.measurement_date || "").localeCompare(a.measurement_date || ""));
  const cleanFacts = facts.filter((r) => r.clean_measurement_flag === "Да");
  const comments = filtered.comments.filter((r) => r.operation_id === operationId);
  const first = planRows[0] || facts[0];
  const title = first ? (first.operation_title || "DI") : operationId;
  const planned = sumBy(planRows, "planned_slots");
  const covered = sumBy(planRows, "covered_slots");
  const remain = sumBy(planRows, "remaining_slots");
  const ratios = facts.map((r) => r.fact_to_group_norm_ratio).filter((v) => v != null);
  const avgRatio = ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : null;

  useEffectA(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="drill-overlay" onClick={onClose} />
      <div className="drill-panel">
        <header className="drill-head">
          <div className="eyebrow">
            <span>DI-карточка · {operationId}</span>
            <button className="close" onClick={onExpand} title="Открыть страницу drill">⤢ страница</button>
            <button className="close" onClick={onClose}>esc</button>
          </div>
          <h2 className="title">{title}</h2>
          <div className="meta">
            {first?.stage && <Pill tone="info" dot={false}>{first.stage}</Pill>}
            {first?.process_block && <Pill tone="violet" dot={false}>{first.process_block}</Pill>}
            {first?.credit_goal_label && <Pill tone="neutral" dot={false}>{first.credit_goal_label}</Pill>}
          </div>
        </header>
        <div className="drill-body">
          <div className="grid cols-2">
            <KpiCard index={0} eyebrow="План / Закрыто" value={planned} format={fmtInt} hint={`${fmtInt(covered)} закрыто · ${fmtInt(remain)} остаток`} hintMono="slots" />
            <KpiCard index={1} eyebrow="Замеров" value={facts.length} format={fmtInt} hint={`${fmtInt(cleanFacts.length)} чистых`} hintMono="meas" />
          </div>
          <div className="grid cols-2">
            <KpiCard index={2} eyebrow="Факт vs норматив" value={avgRatio != null ? avgRatio - 1 : 0} format={fmtSignedPct} hint="среднее отношения" hintMono="avg ratio" delta={avgRatio != null ? avgRatio - 1 : 0} />
            <KpiCard index={3} eyebrow="Комментарии" value={comments.length} format={fmtInt} hint="связанные" hintMono="comments" />
          </div>

          <Rule label="Последние замеры" right={`${facts.length} всего`} />
          <DataTable
            title=""
            sub={`последние ${Math.min(facts.length, 15)} · сортировка по дате`}
            rows={facts.slice(0, 15)}
            columns={[
              { key: "measurement_date", label: "Дата", mono: true, width: 100 },
              { key: "auditor", label: "Проверяющий" },
              { key: "credit_goal_label", label: "Цель", width: 60 },
              { key: "duration_min", label: "Факт, м", numeric: true, render: (v) => fmtNum(v, 0) },
              { key: "fact_to_group_norm_ratio", label: "Ф/Н", numeric: true, render: (v) => <CellDelta value={v - 1} /> },
              { key: "clean_measurement_flag", label: "Чист.", render: (v) => v === "Да" ? <Pill tone="good" dot={false}>да</Pill> : <Pill tone="warn" dot={false}>нет</Pill> },
            ]}
          />
        </div>
      </div>
    </>
  );
}

// ---------- Boot ----------
const root = ReactDOM.createRoot(document.querySelector("#app"));
root.render(<App />);
