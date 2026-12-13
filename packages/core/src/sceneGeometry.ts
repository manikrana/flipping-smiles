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
