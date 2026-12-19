export const aisProtocolFailureCodes = [
  "callback_error",
  "invalid_callback_envelope",
  "invalid_callback_length",
  "missing_table",
  "missing_required_header",
  "missing_course_metadata",
  "feature_loader_changed",
  "menu_tree_contract_changed",
  "menu_group_not_found",
  "menu_target_not_found",
  "menu_target_ambiguous",
  "menu_loader_mismatch",
  "invalid_table_row",
  "invalid_credits",
  "invalid_timetable_slot",
  "generic_error",
  "invalid_grade_row",
  "invalid_grade_value",
  "grades_grid_header_changed",
  "grades_no_data_message_changed",
  "grades_query_result_missing",
  "grades_query_term_not_applied",
  "grades_result_table_unrecognized",
  "grades_detail_target_changed",
  "grades_term_header_changed",
  "grades_code_header_changed",
  "grades_class_section_header_changed",
  "grades_credits_header_changed",
  "grades_selection_header_changed",
  "grades_title_header_changed",
  "grades_semester_header_changed",
  "grades_other_header_changed",
  "grades_metadata_contract_changed",
  "course_catalog_contract_changed",
  "course_catalog_header_changed",
  "course_catalog_row_labels_changed",
  "course_catalog_form_changed",
  "course_catalog_callback_changed",
  "course_catalog_options_changed",
  "course_catalog_public_entry_changed",
  "course_catalog_pagination_changed",
  "course_catalog_state_missing",
  "invalid_course_catalog_query",
  "invalid_course_catalog_row",
  "invalid_course_catalog_value",
  "invalid_course_requirement_value",
  "course_detail_contract_changed",
  "course_detail_schedule_changed",
  "course_detail_target_changed",
  "course_detail_term_mismatch",
  "invalid_course_detail_value",
] as const;

export type AisProtocolFailureCode = (typeof aisProtocolFailureCodes)[number];

/**
 * Features that own a protocol error namespace.
 *
 * A parser reports *why* it failed; the application facade decides which
 * feature namespace the public code belongs to. This list is the one place
 * that knows the relation between the two, so a feature name cannot be added
 * twice by accident.
 */
export const aisProtocolFeatures = [
  "course_catalog",
  "course_detail",
  "timetable",
  "grades",
  "menu",
] as const;

export type AisProtocolFeature = (typeof aisProtocolFeatures)[number];

/** Longest prefix first so `course_catalog_` wins over any shorter overlap. */
const featurePrefixes = [...aisProtocolFeatures].sort(
  (left, right) => right.length - left.length,
);

export type AisProtocolFailure = Readonly<{
  /** Feature that owns the reason, or `null` for shared envelope/table errors. */
  feature: AisProtocolFeature | null;
  /** Reason without the feature prefix, e.g. `credits_header_changed`. */
  reason: string;
}>;

/**
 * Splits a legacy compact code such as `grades_credits_header_changed` into
 * `{ feature: "grades", reason: "credits_header_changed" }`.
 */
export function splitAisProtocolFailureCode(
  code: AisProtocolFailureCode | string,
): AisProtocolFailure {
  for (const feature of featurePrefixes) {
    const prefix = `${feature}_`;
    if (code.startsWith(prefix)) {
      return { feature, reason: code.slice(prefix.length) };
    }
  }
  return { feature: null, reason: code };
}

/**
 * Structured protocol error.
 *
 * New call sites should pass `{ feature, reason }`; the legacy compact code is
 * still accepted so the upstream parsers can migrate gradually. Both forms
 * normalise to the same `feature`/`reason` fields, and `code` remains the
 * compact form for logs and backwards compatibility.
 */
export class AisProtocolError extends Error {
  readonly feature: AisProtocolFeature | null;
  readonly reason: string;
  readonly code: string;

  constructor(failure: AisProtocolFailure | AisProtocolFailureCode) {
    const normalized = normalizeFailure(failure);
    const code =
      normalized.feature === null
        ? normalized.reason
        : `${normalized.feature}_${normalized.reason}`;
    super(code);
    this.name = "AisProtocolError";
    this.feature = normalized.feature;
    this.reason = normalized.reason;
    this.code = code;
  }
}

function normalizeFailure(
  failure: AisProtocolFailure | AisProtocolFailureCode,
): AisProtocolFailure {
  if (typeof failure === "string") return splitAisProtocolFailureCode(failure);

  if (failure.feature === null) {
    // A shared reason may still arrive as a compact code.
    return splitAisProtocolFailureCode(failure.reason);
  }

  const prefix = `${failure.feature}_`;
  return {
    feature: failure.feature,
    reason: failure.reason.startsWith(prefix)
      ? failure.reason.slice(prefix.length)
      : failure.reason,
  };
}
