// Resolve authored clip capabilities before starting movement. No animation
// files are loaded here and the caller still pins and decodes the whole route.
export function directionalClip(kind, facing, hasClip, clipInfo) {
  const base = 'mushu/' + kind;
  const directional = base + '_' + facing;
  if (hasClip(directional)) return directional;
  const info = clipInfo(base);
  if (!hasClip(base) || !info) return null;
  return (info.facing || 'left') !== facing && info.mirrorSafe === false ? null : base;
}
export function routeClipKeys(segments, start, {hasClip,clipInfo,missing}) {
  const keys = [];
  let previous = start;
  let facing = start.facing;
  let lastClip = null;
  const choose = (kind, direction) => directionalClip(kind, direction, hasClip, clipInfo);
  function resolveLanding(segment, facing, lastClip) {
      segment.facing = facing;
      segment.clip = choose('land', facing) || 'mushu/idle';
      if (segment.clip === 'mushu/idle' && lastClip && clipInfo(lastClip)?.includesLanding) {
        segment.clip = lastClip;
        segment.holdTerminal = true;
      } else if (segment.clip === 'mushu/idle') {
        missing('mushu/land');
      }
      if (hasClip(segment.clip)) keys.push(segment.clip);
  }
  for (const segment of segments) {
    if (segment.kind === 'walk' || segment.kind === 'jump') {
      facing = segment.to.x > previous.x + 1 ? 'right'
        : segment.to.x < previous.x - 1 ? 'left' : facing;
      segment.facing = facing;
      segment.clip = choose(segment.kind, facing);
      if (!segment.clip) return null;
      keys.push(segment.clip);
      lastClip = segment.clip;
    } else if (['rise','sit','wake','rest_to_sleep'].includes(segment.kind)) {
      segment.facing = segment.nextFacing || facing;
      segment.clip = choose(segment.kind, segment.facing);
      if (!segment.clip) return null;
      keys.push(segment.clip);
      facing = segment.facing;
    } else {
      resolveLanding(segment, facing, lastClip);
    }
    previous = segment.to;
  }
  return [...new Set(keys)];
}
