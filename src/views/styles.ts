// InfyStrat Letters look: the same brand as InfyStrat Sign (see "InfyStrat Sign UI design").
// Navy #002369, structure blue #2256A2, ink #16203A, muted #556079, rule #D8DFEA, soft rule #EEF2F8, pale ground #F7F9FC.
// IBM Plex Sans for text, Archivo (width 112%) for display headings only. Fonts are served from /brand/.
export const css = `
@font-face{font-family:"InfyPlex";src:url("/brand/plex.woff2") format("woff2");font-weight:400 600;font-display:swap}
@font-face{font-family:"InfyArchivo";src:url("/brand/archivo.woff2") format("woff2");font-weight:100 900;font-stretch:62% 125%;font-display:swap}
:root{--navy:#002369;--blue:#2256A2;--ink:#16203A;--muted:#556079;--line:#D8DFEA;--soft:#EEF2F8;--ground:#F7F9FC;
--bad:#B42318;--good:#1E7A3C;--warn:#8A4B00;
--strip:linear-gradient(90deg,#EF5999 0 20%,#F36E23 20% 40%,#FCC218 40% 60%,#7DA83F 60% 80%,#2256A2 80% 100%);
--sans:"InfyPlex","IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif;--display:"InfyArchivo","InfyPlex",sans-serif;
--shadow:0 24px 60px -32px rgba(0,23,74,.35);color-scheme:light}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font:15px/1.55 var(--sans);color:var(--ink);background:var(--ground);-webkit-font-smoothing:antialiased}
a{color:var(--blue);text-decoration:none}
a:hover{text-decoration:underline;text-underline-offset:3px}
.disp,h1,h2{font-family:var(--display);font-stretch:112%;font-weight:600;letter-spacing:-.02em;color:var(--navy)}
.strip{height:6px;background:var(--strip)}

/* App header: navy band with the white logo, then the colour strip */
header.top{background:var(--navy);color:#fff}
header.top .in{max-width:1120px;margin:0 auto;padding:10px 24px;display:flex;gap:28px;align-items:center;min-height:68px;flex-wrap:wrap}
header.top .brand{display:flex;align-items:center;gap:14px;color:#fff;text-decoration:none}
header.top .brand img{height:46px;width:auto;display:block}
header.top .brand span{font-family:var(--display);font-stretch:112%;font-weight:600;font-size:17px;letter-spacing:-.01em;padding-left:14px;border-left:1px solid rgba(255,255,255,.25)}
header.top nav{display:flex;gap:4px;flex:1;flex-wrap:wrap}
header.top nav a{color:#C9D6F0;padding:7px 12px;border-radius:999px;font-size:14.5px;font-weight:500}
header.top nav a:hover{color:#fff;background:rgba(255,255,255,.08);text-decoration:none}
header.top nav a.on{color:#fff;background:rgba(255,255,255,.14)}
header.top .who{font-size:13.5px;color:#C9D6F0;display:flex;gap:12px;align-items:center}
header.top .who button{height:34px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;font:500 13.5px var(--sans);cursor:pointer}
header.top .who button:hover{background:rgba(255,255,255,.1)}

main{max-width:1120px;margin:0 auto;padding:36px 24px 64px}
.head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:24px}
.rule{display:block;width:40px;height:4px;border-radius:999px;background:var(--blue);margin-bottom:16px}
h1{font-size:30px;line-height:1.1;margin:0 0 6px}
h2{font-size:19px;line-height:1.2;margin:0 0 14px}
p.lead{color:var(--muted);font-size:15.5px;margin:0 0 24px}
.head p.lead,.auth-card p.lead{margin-bottom:0}
.crumb{font-size:13.5px;color:var(--muted);margin-bottom:14px}

.card{background:#fff;border:1px solid var(--line);border-radius:20px;padding:28px;margin-bottom:20px;box-shadow:var(--shadow)}
.card.flat{box-shadow:none}
.muted{color:var(--muted);font-size:13.5px}
hr{border:0;border-top:1px solid var(--soft);margin:22px 0}

table{width:100%;border-collapse:collapse;font-size:14.5px}
th,td{text-align:left;padding:11px 10px;border-bottom:1px solid var(--soft);vertical-align:middle}
th{font-weight:500;color:var(--muted);font-size:13px}
tbody tr:last-child td{border-bottom:0}
tr.off td{color:var(--muted)}
.scroll{overflow-x:auto}

label.field{display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:500;color:var(--ink)}
label.field>span{font-size:14px;font-weight:500}
input[type=text],input[type=email],input[type=date],select,textarea{font:400 15.5px var(--sans);color:var(--ink);background:#fff;border:1px solid var(--line);border-radius:12px;width:100%;min-width:120px}
input[type=text],input[type=email],input[type=date],select{height:48px;padding:0 14px}
table input[type=text],table input[type=email]{height:42px;font-size:14.5px}
textarea{padding:12px 14px;line-height:1.6;resize:vertical}
input:focus-visible,select:focus-visible,textarea:focus-visible{outline:none;border-color:var(--blue);box-shadow:0 0 0 3px rgba(34,86,162,.18)}
input[type=checkbox]{width:18px;height:18px;accent-color:var(--navy)}
label.chk{display:inline-flex;gap:8px;align-items:center;white-space:nowrap;font-size:14.5px;height:48px}

button,.btn{font:600 15px var(--sans);height:46px;padding:0 22px;border-radius:999px;border:0;background:var(--navy);color:#fff;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap}
button:hover,.btn:hover{background:var(--blue);text-decoration:none}
button.ghost,.btn.ghost{background:#fff;color:var(--navy);border:1px solid var(--line);font-weight:500}
button.ghost:hover,.btn.ghost:hover{background:var(--soft);border-color:var(--blue)}
button.small{height:38px;padding:0 16px;font-size:14px}
button:disabled{opacity:.45;cursor:not-allowed}
button:disabled:hover{background:var(--navy)}

.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;align-items:end}
.grid.two{grid-template-columns:repeat(auto-fit,minmax(280px,1fr));align-items:start}
.form{display:flex;flex-direction:column;gap:18px}
.row-btns{display:flex;gap:12px;flex-wrap:wrap;align-items:center}

.msg{padding:12px 16px;border-radius:12px;margin-bottom:18px;font-size:14.5px;border:1px solid}
.msg.ok{background:#EEF7F1;border-color:#BFE0CB;color:var(--good)}
.msg.err{background:#FDF1F0;border-color:#F3C5C1;color:var(--bad)}

.tag{display:inline-flex;align-items:center;font-size:12.5px;font-weight:500;padding:3px 10px;border-radius:999px;background:var(--soft);color:var(--muted);white-space:nowrap}
.tag.warn{background:#FFF4E5;color:var(--warn)}
.tag.good{background:#EEF7F1;color:var(--good)}
.tag.bad{background:#FDF1F0;color:var(--bad)}

.facts{margin:0}.facts div{display:grid;grid-template-columns:150px 1fr;gap:12px;padding:8px 0;border-bottom:1px solid var(--soft)}.facts div:last-child{border-bottom:0}
.facts dt{color:var(--muted);font-size:14px}.facts dd{margin:0;overflow-wrap:anywhere}
.split{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:24px;align-items:start}
.split aside .card{position:sticky;top:20px}
.previews{display:flex;flex-direction:column;gap:18px;align-items:center}.previews img{width:100%;max-width:820px;height:auto;border:1px solid var(--line);background:#fff;box-shadow:var(--shadow);user-select:none;-webkit-user-drag:none}iframe.pdf{width:100%;height:82vh;min-height:560px;border:1px solid var(--line);border-radius:20px;background:#fff;box-shadow:var(--shadow);display:block}
.empty{text-align:center;padding:40px 20px}
.empty p{margin:6px 0 18px}

/* Sign-in: navy brand panel with the world map, white card on the pale ground (as InfyStrat Sign) */
body.auth{background:var(--ground)}
.auth-wrap{min-height:100vh;display:grid;grid-template-columns:44vw 1fr}
.panel{position:relative;background:linear-gradient(rgba(0,35,105,.8),rgba(0,35,105,.8)),url("/brand/world-dots.svg") center 58%/150% auto no-repeat,var(--navy);color:#fff;overflow:hidden}
.panel::after{content:"";position:absolute;left:0;right:0;bottom:0;height:6px;background:var(--strip)}
.panel img{position:absolute;left:64px;top:56px;height:76px;width:auto}
.panel p{position:absolute;left:64px;right:64px;bottom:80px;margin:0;font-family:var(--display);font-stretch:112%;font-weight:600;font-size:clamp(30px,3vw,46px);line-height:1.08;letter-spacing:-.02em}
.auth-main{display:flex;align-items:center;justify-content:center;padding:48px}
.auth-card{width:100%;max-width:440px;background:#fff;border:1px solid var(--line);border-radius:20px;padding:40px;box-shadow:var(--shadow)}
.auth-card h1{font-size:30px}
.auth-card .btn,.auth-card button{width:100%;height:50px;font-size:15.5px}

@media (max-width:1023px){
  .auth-wrap{grid-template-columns:1fr;grid-template-rows:128px 1fr}
  .panel{background:var(--navy)}
  .panel::after{height:5px}
  .panel img{left:50%;transform:translateX(-50%);top:22px;height:72px}
  .panel p{display:none}
  .auth-main{padding:40px 16px;align-items:flex-start}
  .auth-card{padding:28px 22px}
  .split{grid-template-columns:1fr}
  .split aside .card{position:static}
}
@media (max-width:640px){
  header.top .in{padding:10px 16px;gap:12px}
  header.top .brand img{height:38px}
  header.top .brand span{display:none}
  header.top .who span{display:none}
  main{padding:24px 16px 48px}
  .card{padding:20px;border-radius:16px}
  h1{font-size:26px}
  .facts div{grid-template-columns:1fr;gap:0}
}
`;
