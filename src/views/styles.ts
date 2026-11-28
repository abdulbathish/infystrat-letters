export const css = `
:root{--blue:#2256A2;--navy:#002369;--ink:#16203A;--muted:#5A6478;--line:#D8DFEA;--ground:#F7F9FC;--bad:#B42318;--good:#2E7D32;
--strip:linear-gradient(90deg,#EF5999 0 20%,#F36E23 20% 40%,#FCC218 40% 60%,#7DA83F 60% 80%,#2256A2 80%)}
*{box-sizing:border-box}
body{margin:0;font:15px/1.5 "IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--ground)}
a{color:var(--blue)}
.strip{height:4px;background:var(--strip)}
header.top{background:var(--navy);color:#fff}
header.top .in{max-width:1080px;margin:0 auto;padding:12px 16px;display:flex;gap:24px;align-items:center;flex-wrap:wrap}
header.top .brand{font-weight:600;font-size:17px;color:#fff;text-decoration:none;letter-spacing:.2px}
header.top nav{display:flex;gap:16px;flex:1;flex-wrap:wrap}
header.top nav a{color:#C9D6F0;text-decoration:none}
header.top nav a.on,header.top nav a:hover{color:#fff}
header.top .who{font-size:13px;color:#C9D6F0;display:flex;gap:12px;align-items:center}
main{max-width:1080px;margin:0 auto;padding:24px 16px 48px}
h1{font-size:22px;margin:0 0 4px}
p.lead{color:var(--muted);margin:0 0 20px}
.card{background:#fff;border:1px solid var(--line);border-radius:8px;padding:20px;margin-bottom:20px}
.card h2{font-size:16px;margin:0 0 12px}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:8px;border-bottom:1px solid var(--line);vertical-align:middle}
th{font-weight:600;color:var(--muted);font-size:12.5px;text-transform:uppercase;letter-spacing:.3px}
tr.off td{color:var(--muted)}
.scroll{overflow-x:auto}
input[type=text],input[type=email],input[type=date]{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:6px;width:100%;min-width:120px;background:#fff;color:var(--ink)}
input:focus{outline:2px solid var(--blue);outline-offset:-1px}
label.chk{display:inline-flex;gap:6px;align-items:center;white-space:nowrap}
button,.btn{font:inherit;font-weight:600;background:var(--blue);color:#fff;border:0;border-radius:6px;padding:8px 14px;cursor:pointer;text-decoration:none;display:inline-block}
button.ghost{background:transparent;color:inherit;border:1px solid currentColor;padding:4px 10px;font-weight:500}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;align-items:end}
.field span{display:block;font-size:13px;color:var(--muted);margin-bottom:4px}
.msg{padding:10px 14px;border-radius:6px;margin-bottom:16px;font-size:14px}
.msg.ok{background:#E8F5E9;color:var(--good)}
.msg.err{background:#FDECEA;color:var(--bad)}
.tag{display:inline-block;font-size:12px;padding:1px 8px;border-radius:10px;background:var(--ground);border:1px solid var(--line);color:var(--muted)}
.tag.warn{background:#FFF4E5;border-color:#F3C98B;color:#8A4B00}
.signin{min-height:100vh;display:grid;place-items:center;background:var(--navy);padding:16px}
.signin .box{background:#fff;border-radius:10px;max-width:400px;width:100%;overflow:hidden}
.signin .box .pad{padding:28px}
.signin h1{font-size:20px}
.muted{color:var(--muted);font-size:13px}
form.inline{display:inline}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
.tag.good{background:#E8F5E9;border-color:#A5D6A7;color:var(--good)}
.tag.bad{background:#FDECEA;border-color:#F5B7B1;color:var(--bad)}
select,textarea{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:6px;width:100%;background:#fff;color:var(--ink)}
textarea{resize:vertical;line-height:1.5}
.form{display:flex;flex-direction:column;gap:14px}
.grid.two{grid-template-columns:repeat(auto-fit,minmax(260px,1fr));align-items:start}
.row-btns{display:flex;gap:12px;flex-wrap:wrap;margin-top:12px}
button:disabled{opacity:.5;cursor:not-allowed}
.facts{margin:0 0 20px}.facts div{display:grid;grid-template-columns:140px 1fr;gap:12px;padding:4px 0}.facts dt{color:var(--muted)}.facts dd{margin:0;overflow-wrap:anywhere}
iframe.pdf{width:100%;height:80vh;min-height:520px;border:1px solid var(--line);border-radius:8px;background:#fff}
@media (max-width:600px){.facts div{grid-template-columns:1fr;gap:0}}
`;
