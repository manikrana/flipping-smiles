// A 16:9 image can be cropped to a 2:1 spread without losing more than
// 12.5% along either axis. Reject only larger framing mismatches.
export function spreadAspectRatioIssue({ width, height }: { width: number; height: number }) {
  return sceneAspectRatioIssue(width, height, 2);
}

export function sceneAspectRatioIssue(width: number, height: number, target: number) {
  const ratio = width / height;
  if (Math.min(ratio / target, target / ratio) >= 0.85) return null;
  return `The ${width} × ${height} image would require too much cropping to fit the ${target}:1 canvas.`;
}

// With no aspectRatio set, Gemini copies the shape of an input picture, and
// with several inputs it can pick the wrong one: fill-ins came back 3:2 (the
// head sheet) or 16:9 (the body sheet) and the scene was stretched to fit. 2:1
// can't be requested, so the sheets are padded to the scene's shape instead.
export function paddingToShape(width: number, height: number, ratio: number) {
  const across = Math.max(0, Math.round(height * ratio) - width);
  const down = Math.max(0, Math.round(width / ratio) - height);
  const left = Math.floor(across / 2);
  const top = Math.floor(down / 2);
  return { left, right: across - left, top, bottom: down - top };
}

/** Size of the thumbnails compared by wasSqueezed. */
export const SHAPE_THUMB = { width: 128, height: 64 };

// A fill-in can still come back 16:9. Usually the whole approved scene was
// squeezed into that shape, hero included, and printing would trim it and leave
// everything 11% too narrow. Stretching it back is exact. But if the model
// painted more floor or ceiling instead, stretching would be what distorts it.
// So compare both readings with the approved scene: pixels of the result
// stretched to the scene's shape, and of the result trimmed to it.
// Three bytes a pixel. The child is new in both, so spots where neither reading
// looks like the scene are left out.
export function wasSqueezed(scene: Uint8Array, stretched: Uint8Array, trimmed: Uint8Array) {
  const NEW_CONTENT = 90;
  let asStretched = 0;
  let asTrimmed = 0;
  for (let i = 0; i < scene.length; i += 3) {
    const difference = (other: Uint8Array) =>
      Math.abs(scene[i] - other[i]) + Math.abs(scene[i + 1] - other[i + 1]) + Math.abs(scene[i + 2] - other[i + 2]);
    const a = difference(stretched);
    const b = difference(trimmed);
    if (Math.min(a, b) > NEW_CONTENT) continue;
    asStretched += Math.min(a, NEW_CONTENT);
    asTrimmed += Math.min(b, NEW_CONTENT);
  }
  return asStretched < asTrimmed * 0.85;
}

/** The size that undoes the squeeze without losing pixels, or null when the shape is fine or too far off to trust. */
export function unsqueezedSize(width: number, height: number, sceneRatio: number) {
  const ratio = width / height;
  // Book spreads only. Covers are checked and trimmed on their own.
  if (Math.abs(sceneRatio - 2) > 0.05 || Math.abs(ratio / sceneRatio - 1) < 0.02) return null;
  if (sceneAspectRatioIssue(width, height, sceneRatio)) return null;
  return ratio < sceneRatio
    ? { width: Math.round(height * sceneRatio), height }
    : { width, height: Math.round(width / sceneRatio) };
}

export const PRESERVE_SCENE_GEOMETRY =
  "Keep the approved canvas proportions and the geometry of the hero and the background. Avoid stretching, squashing, or skewing the illustration.";

export const SCENE_STRETCH_CHECK =
  "Use STRETCHED only for obvious one-axis stretching, squashing, or skew. Name the visibly deformed features. Allow ordinary cropping, stylized proportions, foreshortening, camera perspective, and mild variation.";

export async function confirmSceneStretch(report: string, verify: (prompt: string) => Promise<string>) {
  const reason = report.match(/^\s*REASON:[ \t]*(.+)$/im)?.[1]?.trim();
  if (!reason || !/^\s*VERDICT:[ \t]*STRETCHED[ \t]*$/im.test(report)) return null;
  try {
    const reply = await verify(
      `Inspect the images independently. A prior check reported: "${reason.slice(0, 300)}". Confirm only if the same severe stretching, compression or skew is clearly visible in the generated image. Compare equivalent views. Allow normal perspective, pose, stylization, cropping, and mild proportion changes. If uncertain, answer CLEAR. Reply on two lines: VERDICT: CONFIRMED or CLEAR, then EVIDENCE: <specific visibly deformed features>.`,
    );
    if (!/^\s*VERDICT:[ \t]*CONFIRMED[ \t]*$/im.test(reply)) return null;
    return reply.match(/^\s*EVIDENCE:[ \t]*(.+)$/im)?.[1]?.trim() || null;
  } catch {
    return null;
  }
}
