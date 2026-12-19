import type {
  AisProtocolError,
  AisProtocolFeature,
} from "../protocol/ais/protocol-error.js";

/**
 * Formats the public `AIS_*` error code for a protocol error.
 *
 * This is the only function that adds the `AIS_`/feature namespace. `facade`
 * names the feature whose operation failed (grades, timetable, ...), or `null`
 * when no facade applies. Because the error carries `feature`/`reason`
 * separately, the feature name can never be added twice.
 */
export function aisPublicErrorCode(
  facade: AisProtocolFeature | null,
  error: AisProtocolError,
): string {
  if (facade === null) return `AIS_${error.code.toUpperCase()}`;

  const namespace = facade.toUpperCase();
  if (error.feature === facade) {
    return `AIS_${namespace}_${error.reason.toUpperCase()}`;
  }

  // The reason belongs to another namespace (for example `menu_loader_mismatch`
  // raised while reading grades). Keep that qualifier and add the facade once.
  return `AIS_${namespace}_${error.code.toUpperCase()}`;
}
