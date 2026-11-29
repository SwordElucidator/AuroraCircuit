import {t} from "./i18n.js";
import {importArchive} from "./ex-packages.js";
const button=(label,action)=>{
  const b=document.createElement("button"); b.className="minor"; b.textContent=t(label); b.onclick=action;
  return b;
};
const arknights = p => p.official && p.id==="arknights";
export const packageLabel = p => arknights(p) ? t(p.name) : (p.official?t("官方"):"EX")+" · "+p.name;

export function showPackageManager(page,packages,change,persistent) {
  const panel=document.createElement("section"); panel.className="package-panel";
  const input=document.createElement("input");
  input.type="file"; input.accept=".zip,application/zip"; input.hidden=true;
  const status=document.createElement("p"); status.setAttribute("role","status");
  if (!persistent) status.textContent=t("此浏览器仅在本次打开期间保留 EX 包。");
  async function run(action) {
    if (panel.inert) return;
    panel.inert=true;
    try { await action(); }
    catch(error) {status.textContent=error.message;}
    finally {panel.inert=false;input.value="";}
  }
  input.onchange=()=>run(async()=>{
    const file=input.files[0]; if (!file) return;
    status.textContent=t("正在检查内容包…");
    const pkg=await importArchive(file);
    const previous=packages.find(p=>p.id===pkg.id);
    if (previous?.official) throw Error(t("官方包受保护"));
    if (previous && !window.confirm(t("将 {0} 从 {1} 替换为 {2}？",previous.name,previous.version,pkg.version))) {
      status.textContent=""; return;
    }
    await change(previous?"update":"install",pkg.id,pkg);
  });
  panel.append(button("导入 ZIP",()=>input.click()),input,status);
  const rows=document.createElement("div"); rows.className="package-list"; panel.append(rows);
  for (const pkg of packages) {
    const row=document.createElement("article"), detail=document.createElement("div");
    const name=document.createElement("strong"), meta=document.createElement("small");
    name.textContent=arknights(pkg) ? t(pkg.name) : pkg.name;
    meta.textContent=[pkg.official?t(arknights(pkg) ? "内置" : "官方 · 内置"):"EX",pkg.version,t("{0} 名角色",pkg.fighters.length),t("{0} 张地图",pkg.stages?.length??0),
      pkg.enabled?t("已启用"):t("已停用")].join(" · ");
    detail.append(name,meta);row.append(detail);
    if (pkg.conflict) { const why=document.createElement("small"); why.textContent=pkg.conflict;detail.append(why); }
    if (!pkg.official) {
      if (!pkg.conflict) row.append(button(pkg.enabled?"停用":"启用",()=>run(()=>change(pkg.enabled?"disable":"enable",pkg.id))));
      row.append(
        button("导出 ZIP",()=>{
          const url=URL.createObjectURL(pkg.zip), link=document.createElement("a");
          link.href=url; link.download=pkg.id+".zip";link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
        }),button("卸载",()=>run(async()=>{
          if (window.confirm(t("卸载 {0}？",pkg.name))) await change("remove",pkg.id);
        })));
    }
    rows.append(row);
  }
  page.append(panel);
}
export function addPackageFilters(grid,packages,selected,onPick,manage,kind) {
  const label=kind==="stages"?"地图包":"角色包";
  const wrap=document.createElement("section"); wrap.className="roster-packages";
  const selectedRow=grid.querySelector(".selected");
  grid.before(wrap);
  const rail=document.createElement("nav"); rail.className="package-tags";rail.setAttribute("aria-label",t(label));
  for (const [id,name] of [["",t("全部")],...packages.filter(p=>p.enabled && p[kind]?.length).map(p=>
    [p.id,packageLabel(p)])]) {
    const tag=button(name,()=>onPick(id));
    tag.dataset.packageId=id;tag.setAttribute("aria-pressed",String(id===selected));rail.append(tag);
  }
  rail.append(button("包管理",manage));
  const controls=document.createElement("div"); controls.className="package-filter-controls";
  const toggle=button(label,()=>{
    const shown=controls.classList.toggle("expanded");
    toggle.setAttribute("aria-expanded",String(shown));
  });
  toggle.classList.add("package-filter-toggle"); toggle.setAttribute("aria-expanded","false");
  controls.append(toggle,rail);wrap.append(controls,grid);
  selectedRow?.focus({preventScroll:true});
}
