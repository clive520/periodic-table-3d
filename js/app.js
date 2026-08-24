(function () {
  const CATEGORIES = [
    ["alkali-metal", "鹼金屬"],
    ["alkaline-earth", "鹼土金屬"],
    ["transition", "過渡金屬"],
    ["post-transition", "過渡後金屬"],
    ["metalloid", "類金屬"],
    ["nonmetal", "非金屬"],
    ["halogen", "鹵素"],
    ["noble-gas", "惰性氣體"],
    ["lanthanide", "鑭系"],
    ["actinide", "錒系"],
    ["unknown", "性質未明"]
  ];
  const CAT_LABEL = Object.fromEntries(CATEGORIES);
  const PHASE = { gas: "氣體", liquid: "液體", solid: "固體", unknown: "未知" };
  const SHELL_NAMES = ["K", "L", "M", "N", "O", "P", "Q"];
  const SHELL_MAX = [2, 8, 18, 32, 32, 18, 8];

  const tableEl = document.getElementById("periodic-table");
  const legendEl = document.getElementById("legend");
  const overlay = document.getElementById("overlay");
  const infoPanel = document.getElementById("info-panel");
  const search = document.getElementById("search");
  const helpDialog = document.getElementById("help-dialog");
  const caption = document.getElementById("stage-caption");

  let activeCat = null;
  let currentZ = 1;
  let viewer = null;

  function byZ(z) {
    return ELEMENTS.find((e) => e.z === z);
  }

  function gridPos(el) {
    if (el.z >= 57 && el.z <= 71) return { col: el.z - 54, row: 9 };
    if (el.z >= 89 && el.z <= 103) return { col: el.z - 86, row: 10 };
    return { col: el.group, row: el.period };
  }

  function renderLegend() {
    legendEl.innerHTML = CATEGORIES.map(([id, name]) =>
      `<button type="button" data-cat="${id}"><i style="background:var(--${id})"></i>${name}</button>`
    ).join("");
    legendEl.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const cat = btn.dataset.cat;
      activeCat = activeCat === cat ? null : cat;
      [...legendEl.querySelectorAll("button")].forEach((b) => b.classList.toggle("active", b.dataset.cat === activeCat));
      applyFilters();
    });
  }

  function renderTable() {
    tableEl.innerHTML = "";
    const frag = document.createDocumentFragment();

    const star = (row, text, color) => {
      const d = document.createElement("div");
      d.className = "placeholder";
      d.style.gridColumn = "3";
      d.style.gridRow = String(row);
      d.style.color = color;
      d.textContent = text;
      frag.appendChild(d);
    };
    star(6, "57–71", "var(--lanthanide)");
    star(7, "89–103", "var(--actinide)");

    const gap = document.createElement("div");
    gap.className = "spacer";
    gap.style.gridColumn = "1 / -1";
    gap.style.gridRow = "8";
    gap.style.height = "12px";
    frag.appendChild(gap);

    const fLabel = (row, text) => {
      const d = document.createElement("div");
      d.className = "f-label";
      d.style.gridColumn = "2";
      d.style.gridRow = String(row);
      d.textContent = text;
      frag.appendChild(d);
    };
    fLabel(9, "鑭系");
    fLabel(10, "錒系");

    ELEMENTS.forEach((el) => {
      const pos = gridPos(el);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cell";
      btn.dataset.z = String(el.z);
      btn.dataset.cat = el.category;
      btn.style.setProperty("--cat", `var(--${el.category})`);
      btn.style.gridColumn = String(pos.col);
      btn.style.gridRow = String(pos.row);
      btn.title = `${el.nameZh}（${el.nameEn}）`;
      btn.innerHTML = `<span class="z">${el.z}</span><span class="sym">${el.symbol}</span><span class="zh">${el.nameZh}</span>`;
      btn.addEventListener("click", () => openElement(el.z));
      frag.appendChild(btn);
    });
    tableEl.appendChild(frag);
  }

  function applyFilters() {
    const q = (search.value || "").trim().toLowerCase();
    tableEl.querySelectorAll(".cell").forEach((cell) => {
      const el = byZ(Number(cell.dataset.z));
      const catOk = !activeCat || el.category === activeCat;
      const text = `${el.z} ${el.symbol} ${el.nameZh} ${el.nameEn}`.toLowerCase();
      const qOk = !q || text.includes(q) || el.symbol.toLowerCase() === q;
      cell.classList.toggle("dim", !(catOk && (!q || qOk)));
      cell.classList.toggle("match", Boolean(q) && qOk && catOk);
    });
  }

  function fmt(v, unit) {
    if (v === null || v === undefined || v === "") return "—";
    return unit ? `${v} ${unit}` : String(v);
  }

  function describeStructure(el) {
    const n = el.electrons.length;
    const valence = el.electrons[n - 1];
    const neutrons = Math.max(0, Math.round(el.mass) - el.z);
    const layers = el.electrons
      .map((c, i) => `${SHELL_NAMES[i]} 層 ${c} 個`)
      .join("、");
    const noble = el.category === "noble-gas";
    let extra = "";
    if (el.group === 1 && el.z !== 1) extra = `它是鹼金屬，最外層只有 1 個電子，很容易失去，因此化學性質活潑。`;
    else if (el.group === 2) extra = `它是鹼土金屬，最外層有 2 個電子，容易失去而形成 +2 離子。`;
    else if (el.group === 17) extra = `它是鹵素，最外層有 7 個電子，差 1 個就滿層，因此容易得到電子。`;
    else if (noble) extra = `最外層已達穩定組態，所以極不活潑，幾乎不參與化學反應。`;
    else if (el.group >= 13 && el.group <= 16 && el.block !== "d") extra = `主族元素的族數可以幫助我們估計價電子數：第 ${el.group} 族的價電子大約是 ${el.group - 10} 個。`;
    else if (el.category === "transition") extra = `過渡金屬的電子會填入內層 d 軌域，所以常有多種氧化數，化合物顏色也較豐富。`;
    else if (el.category === "lanthanide" || el.category === "actinide") extra = `內層 f 軌域正在填充，化學性質彼此相近，這也是它們被單獨列成一列的原因。`;

    return `${el.nameZh}（${el.symbol}）的原子核含有 <strong>${el.z} 個質子</strong>與約 <strong>${neutrons} 個中子</strong>（以相對原子質量估計最常見同位素）。核外有 <strong>${el.z} 個電子</strong>，分布在 <strong>${n} 個電子層</strong>：${layers}。
      <br><br>課堂對應：它在第 <strong>${el.period} 週期</strong>（電子層數 = 週期數），最外層約有 <strong>${valence} 個電子</strong>。${extra}`;
  }

  function shellChart(el) {
    return el.electrons.map((c, i) => {
      const max = SHELL_MAX[i] || 32;
      const pct = Math.min(100, (c / max) * 100);
      return `<div class="shell-row"><span>${SHELL_NAMES[i]}</span><div class="bar"><span style="width:${pct}%"></span></div><span>${c}</span></div>`;
    }).join("");
  }

  function renderInfo(el) {
    const neutrons = Math.max(0, Math.round(el.mass) - el.z);
    infoPanel.innerHTML = `
      <div class="chips">
        <span class="chip">${CAT_LABEL[el.category] || el.category}</span>
        <span class="chip">${el.block} 區</span>
        <span class="chip">第 ${el.period} 週期 · 第 ${el.group} 族</span>
        ${el.radioactive ? `<span class="chip">放射性</span>` : ""}
      </div>
      <div class="stats">
        <div class="stat"><b>原子序</b><span>${el.z}</span></div>
        <div class="stat"><b>相對原子質量</b><span>${el.mass}</span></div>
        <div class="stat"><b>質子 / 中子 / 電子</b><span>${el.z} / ${neutrons} / ${el.z}</span></div>
        <div class="stat"><b>電子組態</b><span>${el.config}</span></div>
        <div class="stat"><b>常溫狀態</b><span>${PHASE[el.phase] || el.phase}</span></div>
        <div class="stat"><b>電負度</b><span>${fmt(el.en)}</span></div>
        <div class="stat"><b>熔點</b><span>${fmt(el.melt, "K")}</span></div>
        <div class="stat"><b>沸點</b><span>${fmt(el.boil, "K")}</span></div>
        <div class="stat"><b>密度</b><span>${fmt(el.density, el.phase === "gas" ? "g/L" : "g/cm³")}</span></div>
        <div class="stat"><b>常見氧化數</b><span>${fmt(el.oxidation)}</span></div>
        <div class="stat"><b>發現</b><span>${el.year || "古代"}</span></div>
        <div class="stat"><b>發現者</b><span>${el.discoverer || "—"}</span></div>
      </div>

      <article class="card highlight">
        <h3>學生必記 · 原子構造</h3>
        <p>${describeStructure(el)}</p>
        <div class="shell-bar">${shellChart(el)}</div>
      </article>

      <article class="card">
        <h3>性質怎麼記</h3>
        <p>${el.properties}</p>
      </article>

      <article class="card">
        <h3>生活與應用</h3>
        <p>${el.uses}</p>
      </article>

      <article class="card">
        <h3>課堂補充與有趣事實</h3>
        <p>${el.facts}</p>
      </article>

      ${el.caution ? `<article class="card warn"><h3>安全提醒</h3><p>${el.caution}</p></article>` : ""}

      ${el.questions && el.questions.length ? `<article class="card">
        <h3>想一想</h3>
        <ol>${el.questions.map((q) => `<li>${q}</li>`).join("")}</ol>
      </article>` : ""}
    `;
  }

  function openElement(z) {
    const el = byZ(z);
    if (!el) return;
    currentZ = z;
    overlay.hidden = false;
    document.getElementById("detail-symbol").textContent = el.symbol;
    document.getElementById("detail-name").textContent = el.nameZh;
    document.getElementById("detail-sub").textContent = `${el.nameEn} · 原子序 ${el.z}`;
    document.getElementById("detail-symbol").style.color = getComputedStyle(document.documentElement).getPropertyValue(`--${el.category}`);
    renderInfo(el);
    caption.textContent = document.getElementById("view-mode").value === "cloud"
      ? "電子雲示意 · 點的疏密代表電子出現的機率"
      : "波耳模型 · 電子沿電子層運行（教學示意）";
    if (!viewer) viewer = new AtomViewer(document.getElementById("atom-canvas"));
    viewer.mode = document.getElementById("view-mode").value;
    viewer.showLabels = document.getElementById("show-labels").checked;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => viewer.load(el));
    });
  }

  function closeOverlay() {
    overlay.hidden = true;
  }

  function step(delta) {
    const next = Math.min(118, Math.max(1, currentZ + delta));
    openElement(next);
  }

  renderLegend();
  renderTable();
  search.addEventListener("input", applyFilters);
  document.getElementById("btn-back").addEventListener("click", closeOverlay);
  document.getElementById("btn-prev").addEventListener("click", () => step(-1));
  document.getElementById("btn-next").addEventListener("click", () => step(1));
  document.getElementById("btn-help").addEventListener("click", () => helpDialog.showModal());
  document.getElementById("view-mode").addEventListener("change", (e) => {
    if (viewer) {
      viewer.setMode(e.target.value);
      caption.textContent = e.target.value === "cloud"
        ? "電子雲示意 · 點的疏密代表電子出現的機率"
        : "波耳模型 · 電子沿電子層運行（教學示意）";
    }
  });
  document.getElementById("speed").addEventListener("input", (e) => {
    if (viewer) viewer.speed = Number(e.target.value);
  });
  document.getElementById("show-labels").addEventListener("change", (e) => {
    if (viewer) viewer.setLabels(e.target.checked);
  });
  document.getElementById("btn-reset-cam").addEventListener("click", () => viewer && viewer.resetCamera());

  document.addEventListener("keydown", (e) => {
    if (overlay.hidden) return;
    if (e.key === "Escape") closeOverlay();
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "ArrowRight") step(1);
  });

  try {
    if (!localStorage.getItem("pt3d-help-seen")) {
      helpDialog.showModal();
      localStorage.setItem("pt3d-help-seen", "1");
    }
  } catch (err) {
    helpDialog.showModal();
  }
})();
