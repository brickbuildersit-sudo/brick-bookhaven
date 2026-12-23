import {foregroundMask} from './window-layers.mjs';
export const css = String.raw`
:root{color-scheme:dark;font-family:Georgia,"Times New Roman",serif;background:#170d09;color:#f6d49d}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:#170d09}
body{min-height:100svh;display:grid;place-items:center;position:relative;isolation:isolate}.ambient{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(36px) brightness(.30);transform:scale(1.10);z-index:-3;pointer-events:none}
.stage{position:relative;width:min(100vw,720px,calc(100svh * 2 / 3));aspect-ratio:2/3;isolation:isolate;container-type:inline-size;overflow:hidden;background:#27150d}
.scene,.snow,.scene-foreground,.effects{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;pointer-events:none}
.scene{z-index:-4}.snow{z-index:-3}.scene-foreground{z-index:-2;mask-image:url("${foregroundMask}");mask-size:100% 100%;mask-repeat:no-repeat;mask-mode:alpha}.effects{z-index:-1}
.header{position:absolute;top:5.1%;left:4%;right:4%;text-align:center;text-shadow:0 2px 5px #180c08}
.kicker{font-size:2.65cqw;letter-spacing:.21em;margin:0;font-weight:600}
h1{font-weight:400;font-style:italic;font-size:6.65cqw;line-height:1.05;margin:2.1cqw 0 1.6cqw;white-space:nowrap;letter-spacing:-.045em}
.subtitle{font-size:3.1cqw;font-style:italic;line-height:1.2;margin:0;letter-spacing:.015em}
.tag{position:absolute;top:45.7%;left:54.7%;width:13%;height:6.1%;text-align:center;transform:rotate(-17deg);color:#5c3016;font-family:Georgia,serif;font-style:italic;font-size:3.6cqw;line-height:1.03;display:grid;place-content:center;overflow:hidden}
.tag span{display:block; overflow-wrap:anywhere}
.clock{position:absolute;left:24.1%;top:67.3%;width:51.8%;height:6.5%;display:grid;grid-template-columns:repeat(4,1fr);align-items:center;text-align:center}
.clock-cell{min-width:0;position:relative;display:flex;flex-direction:column;align-items:center;gap:0.1cqw}
.clock-cell+ .clock-cell:before{content:"";position:absolute;left:0;top:16%;bottom:24%;width:1px;background:#cf965d}
.digits{font-size:6.1cqw;line-height:1.05;font-variant-numeric:tabular-nums;font-weight:400;color:#f5d69c}
.unit{font-size:2.0cqw;letter-spacing:.055em;line-height:1.15}
.release-date{position:absolute;top:78.2%;width:100%;text-align:center;font-size:3.55cqw;line-height:1.1;font-style:italic;margin:0}
.gate-form{position:absolute;left:20.6%;top:84.2%;width:58.6%;height:5.38%;display:flex;align-items:center;gap:0;margin:0;color:#f6d49d}
.form-key{width:12%;padding:0 0 0 4%;display:grid;place-content:center}
.form-key svg,.submit svg{width:3.65cqw;height:3.65cqw;display:block}
.gate-form input{min-width:0;flex:1;height:max(100%,44px);font:inherit;font-size:max(12px,2.9cqw);color:#f7d4a0;background:transparent;border:0;padding:0 1.3cqw;outline:none}
.gate-form input::placeholder{color:#f7d4a0;opacity:1}
.gate-form input:focus-visible{outline:2px solid #ffdf9b;outline-offset:-3px;border-radius:4px}
.submit{flex:0 0 14.6%;height:max(100%,44px);display:grid;place-content:center;border:0;border-radius:0 7px 7px 0;background:transparent;cursor:pointer;color:#36180a}
.submit:hover{background:rgba(255,230,173,.2)}.submit:focus-visible{outline:2px solid #fff5d4;outline-offset:-3px}
.pause{position:absolute;right:2.8%;bottom:2.3%;width:44px;height:44px;background:#210f0c99;color:#f0cf92;border:1px solid #d1a26388;border-radius:50%;display:grid;place-content:center;cursor:pointer}
.pause svg{width:17px;height:17px}
.pause:focus-visible{outline:2px solid #fff0c0;outline-offset:2px}
.error{position:absolute;top:90.5%;left:8%;right:8%;text-align:center;font-size:max(12px,2.6cqw);color:#ffe1ae;margin:0}
.released .subtitle{font-size:3.4cqw}
.released .clock {display:flex;justify-content:center;font-style:italic;font-size:3.5cqw;line-height:1.12;padding:0 5cqw}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media(max-width:640px){.stage{width:100vw;max-width:none}.gate-form{height:max(5.38%,44px);top:calc(86.9% - max(2.69%,22px))}.pause{width:44px;height:44px;bottom:0.5%}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
@media(max-width:340px){.gate-form input{font-size:11px}.subtitle{font-size:3.05cqw}}
`;
