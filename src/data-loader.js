(function () {
  const REQUIRED_FILES = [
    "manifest",
    "plan_group",
    "fact_measurement",
    "custom_action",
    "custom_matches",
    "audit_event",
    "adjusted_plan_changes",
    "remaining_slot",
    "quality_checks",
    "kpi_summary",
    "comment_analysis",
    "plan_fact_summary",
    "coverage_diagnostics",
    "operation_plan_fact",
    "content_share_distribution",
    "all_comparable_rows",
    "adjusted_plan_exclusions",
    "measurement_outliers",
    "visual_plan_fact_summary",
    "visual_operation_plan_fact",
    "visual_content_share_distribution",
    "visual_all_comparable_rows",
  ];

  const OPTIONAL_FILES = {
    custom_action_to_di_mapping: [],
    auditor_structured_profiles: [],
    process_feedback_synthesis: {},
  };

  const DATA_BASE = "./public/data/";

  function n(value, fallback = 0) {
    if (value === null || value === undefined || value === "") return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function clean(value) {
    return value == null ? "" : String(value).trim();
  }

  function unique(values) {
    return Array.from(new Set(values.map(clean).filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, "ru", { numeric: true, sensitivity: "base" }),
    );
  }

  function groupBy(rows, key) {
    const map = new Map();
    for (const row of rows) {
      const value = typeof key === "function" ? key(row) : row[key];
      const label = clean(value) || "Не указано";
      if (!map.has(label)) map.set(label, []);
      map.get(label).push(row);
    }
    return map;
  }

  function sum(rows, field) {
    return rows.reduce((acc, row) => acc + n(row[field]), 0);
  }

  function normalizeMatchStatus(status) {
    if (status === "Надежно сопоставлено" || status === "Надёжно сопоставлено") {
      return "Надёжное";
    }
    if (status === "Сопоставлено условно") return "Условное";
    return status || "Не сопоставлено";
  }

  function normalizeSeverity(severity) {
    if (severity === "Предупреждение") return "Внимание";
    if (severity === "Высокая") return "Замечание";
    if (severity === "Средняя") return "Замечание";
    if (severity === "Низкая") return "Информация";
    return severity || "Информация";
  }

  function trend(length, start, end) {
    if (!Number.isFinite(start)) start = 0;
    if (!Number.isFinite(end)) end = start;
    return Array.from({ length }, (_, index) => {
      const t = length === 1 ? 1 : index / (length - 1);
      return start + (end - start) * t;
    });
  }

  function getFirstByOperation(planGroup) {
    const map = new Map();
    for (const row of planGroup) {
      if (!map.has(row.operation_id)) map.set(row.operation_id, row);
    }
    return map;
  }

  function isAdjusted(row) {
    return row.exclude_from_adjusted_plan !== "Да";
  }

  function isOperationAdjusted(row, fields = ["operation_id"]) {
    const excluded = window.__ADJUSTED_EXCLUDED_OPS || new Set();
    return !fields.some((field) => excluded.has(clean(row[field])));
  }

  function mapPayload(raw) {
    window.__ADJUSTED_EXCLUDED_OPS = new Set(
      (raw.adjusted_plan_exclusions || []).map((row) => clean(row.operation_id)),
    );
    const rawPlanGroup = raw.plan_group.map((row) => ({
      ...row,
      planned_slots: n(row.planned_slots),
      covered_slots: n(row.covered_slots),
      remaining_slots: n(row.remaining_slots),
      extra_fact_count: n(row.extra_fact_count),
      planned_group_minutes_total: n(row.planned_group_minutes_total),
      completion_ratio: n(row.planned_slots) ? n(row.covered_slots) / n(row.planned_slots) : 0,
      norm_min: n(row.group_norm_minutes),
    }));
    const planGroup = rawPlanGroup.filter(isAdjusted);

    const opMap = getFirstByOperation(planGroup);
    const measurementOutliers = raw.measurement_outliers || [];
    const visualOutlierIds = new Set(measurementOutliers.map((row) => clean(row.measurement_id)));
    const comparableByMeasurement = new Map(
      (raw.all_comparable_rows || []).map((row) => [row.measurement_id, row]),
    );
    const factMeasurementAll = raw.fact_measurement.map((row) => {
      const comparable = comparableByMeasurement.get(row.measurement_id);
      return {
      ...row,
      duration_min: n(row.duration_min, null),
      group_norm_minutes: n(row.group_norm_minutes, null),
      full_group_norm_minutes: n(row.group_norm_minutes, null),
      observed_norm_minutes: n(comparable?.selected_norm_minutes, null),
      selected_norm_minutes: n(comparable?.selected_norm_minutes, null),
      content_share_for_time: n(comparable?.content_share_for_time, null),
      observed_ratio_row: n(comparable?.observed_ratio_row, null),
      has_unweighted_selected_content: comparable?.has_unweighted_selected_content ?? null,
      fact_to_group_norm_ratio: n(row.fact_to_group_norm_ratio, null),
      time_delta_vs_group_norm_min: n(row.time_delta_vs_group_norm_min, null),
      quality_flag: row.quality_flag || row.measurement_quality_class || "",
      is_custom_item: row.has_custom_items || "",
      fact_usage_status: row.fact_usage_status || "",
      has_selected_items: row.has_selected_items || "",
      };
    }).filter(isAdjusted);
    const factMeasurement = factMeasurementAll.filter((row) => !visualOutlierIds.has(clean(row.measurement_id)));

    const matchesById = new Map();
    const customMatches = raw.custom_matches.map((row, index) => {
      const statusFull = row.match_status || "Не сопоставлено";
      const mapped = {
        ...row,
        custom_id: row.custom_item_id || `custom-${index + 1}`,
        match_status_full: statusFull,
        match_status: normalizeMatchStatus(statusFull),
        match_score: n(row.match_score),
        parent_stage: row.parent_stage || row.stage || "",
        parent_credit_goal_label: row.parent_credit_goal_label || row.credit_goal_label || "",
      };
      matchesById.set(mapped.custom_item_id, mapped);
      return mapped;
    }).filter((row) => isOperationAdjusted(row, ["parent_operation_id", "matched_operation_id"]));

    const llmMap = new Map(
      (raw.custom_action_to_di_mapping || []).map((r) => [r.custom_item_id, r])
    );

    const customAction = raw.custom_action.map((row, index) => {
      const customId = row.custom_item_id || `custom-${index + 1}`;
      const match = matchesById.get(customId) || {};
      const llm = llmMap.get(customId) || {};

      const hasLlm = llm.matched_operation_id && llm.match_scope !== "no_match";
      const matchedOpId = hasLlm ? llm.matched_operation_id : (match.matched_operation_id || "");
      const matchedOpTitle = hasLlm ? (llm.matched_operation_title || "") : (match.matched_operation_title || "");
      const matchedStage = hasLlm ? (llm.matched_stage || "") : (match.matched_stage || "");
      const matchedGoal = hasLlm ? (llm.matched_credit_goal_label || "") : (match.matched_credit_goal_label || "");
      const confidence = llm.match_confidence != null ? llm.match_confidence : n(row.match_score ?? match.match_score);
      const matchStatus = confidence >= 0.7 ? "Надёжное" : confidence >= 0.4 ? "Условное" : "Не сопоставлено";

      return {
        ...row,
        custom_id: customId,
        custom_item_id: customId,
        custom_item_text: row.custom_item_text || row.custom_reason || row.comment || "",
        parent_stage: row.stage || match.parent_stage || "",
        parent_credit_goal_label: row.credit_goal_label || match.parent_credit_goal_label || "",
        operation_id: row.parent_operation_id || match.parent_operation_id || "",
        matched_operation_id: matchedOpId,
        matched_operation_title: matchedOpTitle,
        matched_stage: matchedStage,
        matched_credit_goal_label: matchedGoal,
        match_score: confidence,
        match_confidence: confidence,
        match_status: matchStatus,
        match_status_full: matchStatus,
        match_scope: llm.match_scope || "",
        match_reasoning: llm.match_reasoning || match.match_comment || "",
      };
    }).filter((row) => isAdjusted(row) && isOperationAdjusted(row, ["operation_id", "parent_operation_id", "matched_operation_id"]));

    const auditEvent = raw.audit_event.map((row, index) => ({
      ...row,
      audit_id: row.object_id || row.measurement_id || `audit-${index + 1}`,
      severity: normalizeSeverity(row.severity),
    })).filter((row) => isAdjusted(row) && isOperationAdjusted(row, ["operation_id"]));

    const adjustedChanges = raw.adjusted_plan_changes.map((row) => ({
      ...row,
      change_slots: n(row.change_slots),
      confidence: n(row.confidence),
    })).filter((row) => isAdjusted(row) && isOperationAdjusted(row, ["operation_id"]));

    const remainingSlot = raw.remaining_slot.map((row) => ({
      ...row,
      planned_minutes: n(row.planned_minutes),
      priority: row.priority || row.remaining_priority || "Не указан",
    })).filter((row) => isAdjusted(row) && isOperationAdjusted(row, ["operation_id"]));

    const commentsRaw = raw.comment_analysis.comments || [];
    const comments = commentsRaw.map((row) => ({
      ...row,
      text: row.comment_text || row.short_summary || "",
      date: row.date || row.measurement_date || "",
      severity: normalizeSeverity(row.severity),
      actionability_score: n(row.actionability_score),
      confidence: n(row.confidence),
    })).filter((row) => isAdjusted(row) && isOperationAdjusted(row, ["operation_id"]));

    const overview = raw.kpi_summary.overview || {};
    const planFactSummary = raw.visual_plan_fact_summary || raw.plan_fact_summary || [];
    const visualClean = planFactSummary.find((row) => row.analysis_slice === "clean_comparable");
    const requiredRemeasure = adjustedChanges.filter((row) => row.change_type === "Повторить замер").length;
    const customUnmatched = customMatches.filter((row) => row.match_status === "Не сопоставлено").length;
    const records = raw.manifest.row_counts || {};
    const kpiSummary = {
      overview: {
        data_trust_score: n(overview.data_trust_score),
        fact_completion: n(overview.fact_completion_ratio),
        planned_slots: n(overview.planned_slots),
        covered_slots: n(overview.covered_slots),
        remaining_slots: n(overview.remaining_slots),
        extra_fact_count: n(overview.extra_fact_count),
        adjusted_methodology: n(overview.adjusted_plan_slots_methodology),
        adjusted_soft: n(overview.adjusted_plan_slots_soft),
        fact_duration: n(visualClean?.fact_minutes ?? overview.observed_content_fact_duration_total ?? overview.fact_duration_total),
        norm_duration: n(visualClean?.observed_norm_minutes ?? overview.observed_content_norm_duration_total ?? overview.norm_duration_total),
        time_delta: n(visualClean?.observed_variance_min ?? overview.observed_content_time_delta_total_min ?? overview.time_delta_total_min),
        time_delta_pct: n(visualClean?.observed_ratio != null ? visualClean.observed_ratio - 1 : overview.observed_content_time_delta_total_percent ?? overview.time_delta_total_percent),
        clean_measurements: n(visualClean?.measurements ?? overview.observed_content_measurements_clean ?? overview.clean_measurement_count),
        clean_ratio: n(overview.clean_measurement_ratio),
        clean_normative_coverage: n(overview.clean_normative_item_coverage_ratio),
        custom_total: n(overview.custom_actions_total),
        custom_unmatched: customUnmatched,
        critical_audit: auditEvent.filter((row) => row.severity === "Критично").length,
        required_remeasure: requiredRemeasure,
        visual_outlier_count: measurementOutliers.length,
      },
      data_trust_components: {
        coverage: n(raw.kpi_summary.data_trust_components?.coverage_completeness_score),
        clean: n(raw.kpi_summary.data_trust_components?.clean_measurement_score),
        reference_integrity: n(raw.kpi_summary.data_trust_components?.norm_mapping_score),
        norms: n(raw.kpi_summary.data_trust_components?.norm_mapping_score),
        audit: n(raw.kpi_summary.data_trust_components?.audit_severity_score),
        custom_match: n(raw.kpi_summary.data_trust_components?.custom_resolution_score),
      },
    };

    const operations = Array.from(opMap.values()).map((row) => ({
      operation_id: row.operation_id,
      operation_title: row.operation_title,
      stage: row.stage,
      process_block: row.process_block,
      norm_min: n(row.group_norm_minutes),
    }));

    const constants = {
      CREDIT_GOALS: unique(planGroup.map((row) => row.credit_goal_label)),
      STAGES: unique(planGroup.map((row) => row.stage)),
      PROCESS_BLOCKS: unique(planGroup.map((row) => row.process_block)),
      OPERATIONS: unique(planGroup.map((row) => row.operation_id)),
      AUDITORS: unique([
        ...factMeasurement.map((row) => row.auditor),
        ...customAction.map((row) => row.auditor),
        ...comments.map((row) => row.auditor),
      ]),
      EMPLOYEES: unique([
        ...factMeasurement.map((row) => row.employee),
        ...customAction.map((row) => row.employee),
        ...comments.map((row) => row.employee),
      ]),
      CLEAN_FLAGS: unique(factMeasurement.map((row) => row.clean_measurement_flag)),
      QUALITY_FLAGS: unique(factMeasurement.map((row) => row.quality_flag)),
      CUSTOM_TYPES: unique(customAction.map((row) => row.custom_type)),
    };

    return {
      operations,
      plan_group: planGroup,
      fact_measurement: factMeasurement,
      fact_measurement_all: factMeasurementAll,
      custom_action: customAction,
      custom_matches: customMatches,
      audit_event: auditEvent,
      adjusted_plan_changes: adjustedChanges,
      remaining_slot: remainingSlot,
      comments,
      quality_checks: raw.quality_checks.checks || [],
      plan_fact_summary: planFactSummary,
      coverage_diagnostics: raw.coverage_diagnostics || [],
      operation_plan_fact: raw.visual_operation_plan_fact || raw.operation_plan_fact || [],
      content_share_distribution: raw.visual_content_share_distribution || raw.content_share_distribution || [],
      all_comparable_rows: raw.all_comparable_rows || [],
      visual_all_comparable_rows: raw.visual_all_comparable_rows || [],
      adjusted_plan_exclusions: raw.adjusted_plan_exclusions || [],
      measurement_outliers: measurementOutliers,
      auditor_structured_profiles: raw.auditor_structured_profiles || [],
      process_feedback_synthesis: raw.process_feedback_synthesis || {},
      kpi_summary: kpiSummary,
      manifest: {
        source_file: raw.manifest.source_file,
        generated_at: raw.manifest.generated_at,
        quality_status: raw.manifest.quality_status,
        version: "real-data",
        records: {
          plan_group: records.plan_group || planGroup.length,
          fact_measurement: records.fact_measurement || factMeasurement.length,
          custom_action: records.custom_action || customAction.length,
          audit_event: records.audit_event || auditEvent.length,
          comments: records["comment_analysis.comments"] || comments.length,
        },
      },
      sparklines: {
        fact_completion: trend(5, Math.max(0, kpiSummary.overview.fact_completion - 0.18), kpiSummary.overview.fact_completion),
        clean_ratio: trend(5, Math.max(0, kpiSummary.overview.clean_ratio - 0.14), kpiSummary.overview.clean_ratio),
        time_delta_pct: trend(5, kpiSummary.overview.time_delta_pct * 0.7, kpiSummary.overview.time_delta_pct),
        custom_unmatched: trend(5, kpiSummary.overview.custom_unmatched + 12, kpiSummary.overview.custom_unmatched).map(Math.round),
        critical_audit: trend(5, kpiSummary.overview.critical_audit + 4, kpiSummary.overview.critical_audit).map(Math.round),
        remaining_slots: trend(5, kpiSummary.overview.remaining_slots + 30, kpiSummary.overview.remaining_slots).map(Math.round),
      },
      constants,
      _raw: raw,
      _groups: { groupBy, sum },
    };
  }

  window.loadDashboardData = async function loadDashboardData() {
    if (window.MOCK_DATA) return window.MOCK_DATA;
    const requiredEntries = await Promise.all(
      REQUIRED_FILES.map(async (name) => {
        const response = await fetch(`${DATA_BASE}${name}.json`);
        if (!response.ok) throw new Error(`Не найден файл public/data/${name}.json`);
        return [name, await response.json()];
      }),
    );
    const optionalEntries = await Promise.all(
      Object.entries(OPTIONAL_FILES).map(async ([name, fallback]) => {
        const response = await fetch(`${DATA_BASE}${name}.json`);
        if (!response.ok) return [name, fallback];
        return [name, await response.json()];
      }),
    );
    const raw = Object.fromEntries([...requiredEntries, ...optionalEntries]);
    window.MOCK_DATA = mapPayload(raw);
    return window.MOCK_DATA;
  };
})();
