// Scene depth map measured against the approved 1024 × 1536 plate.
// Apertures are strictly inside the six panes. The gold rules and holly
// ornament are foreground: their pixels must never be covered by flakes.
export const GLASS_APERTURES = [
 [516,0,132,87], [516,87,92,18], [516,105,132,22],
 [688,0,157,87], [720,87,125,18], [688,105,157,22],
 [884,0,140,127],
 [516,162,132,96], [600,258,48,24], [600,301,48,15],
 [688,162,157,119], [722,281,123,20], [688,301,157,15],
 [884,162,140,154]
];
const holes=GLASS_APERTURES.map(([x,y,w,h])=>`M${x} ${y}h${w}v${h}h-${w}Z`).join('');
// Alpha mask for a physical foreground plate: room, window frame and
// ornaments retain original pixels, while the glass openings are transparent.
export const foregroundMask='data:image/svg+xml,'+encodeURIComponent(
 '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1536"><path fill="white" fill-rule="evenodd" d="M0 0H1024V1536H0Z'+holes+'"/></svg>'
);
