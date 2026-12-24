// Release is a server-owned instant; this module never authorizes access.
export const CHRISTMAS_RELEASE = Date.parse('2026-12-25T00:00:00-03:00');
export function clockParts(now, end = CHRISTMAS_RELEASE) {
  if (!Number.isFinite(now) || !Number.isFinite(end)) throw new TypeError('Invalid clock');
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  return {seconds, parts:[Math.floor(seconds/86400),Math.floor(seconds%86400/3600),Math.floor(seconds%3600/60),seconds%60]};
}
export function readableClock(parts) {
  const unit = [['día','días'],['hora','horas'],['minuto','minutos'],['segundo','segundos']];
  return parts.map((v,i)=>v+' '+unit[i][v===1?0:1]).join(', ');
}
