(function () {
  "use strict";

  const GOLPES = window.GOLPES || [];
  const FAIXAS = [
    { nome: "Cinza", cor: "#9e9e9e" },
    { nome: "Azul", cor: "#2f6fde" },
    { nome: "Amarela", cor: "#f2d200" },
    { nome: "Laranja", cor: "#f08a00" },
    { nome: "Verde", cor: "#2e9e44" },
    { nome: "Roxa", cor: "#8a3fd1" },
    { nome: "Marrom", cor: "#7a4a22" },
  ];
  const GRUPOS = ["Nage waza", "Katame waza", "Ukemi", "Rei e Shisei", "Nage no Kata"];
  const GRUPOS_PADRAO = ["Nage waza", "Katame waza"];
  const CHAVE = "flashcards-judo:v1";
  // Tipos de cartão: "escrever" = vê a foto e escreve o nome;
  // "escolher" = vê o nome e escolhe a foto certa entre N_OPCOES.
  const MODOS = ["escrever", "escolher"];
  const N_OPCOES = 3;

  const $ = (id) => document.getElementById(id);

  // ---------- persistência (só conveniência; funciona sem) ----------
  function carregar() {
    try { return JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { return {}; }
  }
  function salvar() {
    try { localStorage.setItem(CHAVE, JSON.stringify(estado.salvo)); } catch (e) { /* ignora */ }
  }

  const estado = {
    salvo: Object.assign({ faixas: FAIXAS.map((f) => f.nome), grupos: GRUPOS_PADRAO, modos: MODOS, dica: false, erros: false, stats: {} }, carregar()),
    modo: null,   // tipo do cartão atual: "escrever" | "escolher"
    opcoes: [],   // golpes mostrados como opção no tipo "escolher"
    fila: [],
    atual: null,
    respondido: false,
    resultadoAtual: null, // "certo" | "quase" | "errado"
    acertos: 0,
    errosSessao: 0,
    errados: new Map(),
    passos: new Map(), // id -> etapa de revisão (só para golpes errados nesta sessão)
    desfazer: null,     // estado anterior à última resposta, para "Na verdade eu…"
  };

  // ---------- repetição espaçada dentro da sessão ----------
  // Quantos cartões depois o golpe volta. Errou → etapa 0 (~3 cartões).
  // Cada acerto seguido avança uma etapa (~8, depois ~20); acertando na última
  // etapa o golpe é considerado fixado e sai da sessão. Errar volta à etapa 0.
  // Golpe acertado de primeira não volta.
  const REVISAO = [3, 8, 20];
  const VARIACAO = 2; // soma 0..2 posições aleatórias para não decorar a ordem

  // ---------- comparação de respostas ----------
  function normalizar(s) {
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }
  function distancia(a, b) {
    const m = a.length, n = b.length;
    let ant = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      ant = cur;
    }
    return ant[n];
  }
  function avaliar(resposta, golpe) {
    const r = normalizar(resposta);
    if (!r) return "errado";
    const alvos = [golpe.nome].concat(golpe.aliases || []).map(normalizar);
    if (alvos.includes(r)) return "certo";
    const tolerancia = (alvo) => (alvo.length <= 8 ? 1 : 2);
    if (alvos.some((a) => distancia(r, a) <= tolerancia(a))) return "quase";
    return "errado";
  }

  // ---------- tela de configuração ----------
  function montarChips() {
    const contar = (campo, valor) => GOLPES.filter((g) => g[campo] === valor).length;

    $("filtroFaixa").innerHTML = FAIXAS.map((f) => `
      <label class="chip">
        <input type="checkbox" value="${f.nome}" ${estado.salvo.faixas.includes(f.nome) ? "checked" : ""}>
        <span class="bolinha" style="background:${f.cor}"></span>${f.nome}
        <small>${contar("faixa", f.nome)}</small>
      </label>`).join("");

    $("filtroGrupo").innerHTML = GRUPOS.map((g) => `
      <label class="chip">
        <input type="checkbox" value="${g}" ${estado.salvo.grupos.includes(g) ? "checked" : ""}>
        ${g} <small>${contar("grupo", g)}</small>
      </label>`).join("");

    for (const inp of $("filtroModo").querySelectorAll("input")) inp.checked = estado.salvo.modos.includes(inp.value);
    $("optDica").checked = !!estado.salvo.dica;
    $("optErros").checked = !!estado.salvo.erros;
    atualizarContagem();
  }

  function lerFiltros() {
    const marcados = (id) => [...$(id).querySelectorAll("input:checked")].map((i) => i.value);
    estado.salvo.faixas = marcados("filtroFaixa");
    estado.salvo.grupos = marcados("filtroGrupo");
    estado.salvo.modos = marcados("filtroModo");
    estado.salvo.dica = $("optDica").checked;
    estado.salvo.erros = $("optErros").checked;
    salvar();
  }

  function selecionados() {
    return GOLPES.filter((g) => estado.salvo.faixas.includes(g.faixa) && estado.salvo.grupos.includes(g.grupo));
  }

  function atualizarContagem() {
    const n = selecionados().length;
    const semModo = estado.salvo.modos.length === 0;
    $("contagem").textContent = semModo ? "Escolha pelo menos um tipo de cartão" : n === 1 ? "1 cartão" : `${n} cartões`;
    $("btnIniciar").disabled = n === 0 || semModo;
  }

  // ---------- sessão ----------
  function embaralhar(lista) {
    const a = lista.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function iniciar(lista) {
    let fila = embaralhar(lista);
    if (estado.salvo.erros) {
      const peso = (g) => {
        const s = estado.salvo.stats[g.id] || { c: 0, e: 0 };
        return s.e - s.c;
      };
      fila = fila.sort((a, b) => peso(b) - peso(a)); // sort é estável: empates continuam embaralhados
    }
    estado.fila = fila;
    estado.acertos = 0;
    estado.errosSessao = 0;
    estado.errados = new Map();
    estado.passos = new Map();
    mostrar("telaCartao");
    $("placar").hidden = false;
    proximo();
  }

  function mostrar(tela) {
    for (const id of ["telaConfig", "telaCartao", "telaFim", "telaApostila"]) $(id).hidden = id !== tela;
  }

  function atualizarPlacar() {
    $("nAcertos").textContent = estado.acertos;
    $("nErros").textContent = estado.errosSessao;
    $("nRestantes").textContent = estado.fila.length + (estado.respondido || !estado.atual ? 0 : 1);
  }

  // ---------- tipo "escolher": opções de foto ----------
  function nomesDe(g) {
    return [g.nome].concat(g.aliases || []).map(normalizar);
  }
  // Dois golpes "conflitam" se compartilham algum nome aceito (ex.: Seoi nage × Ippon seoi nage,
  // ou o mesmo golpe na Nage no Kata) — não podem aparecer juntos como opções.
  function conflita(a, b) {
    const na = nomesDe(a);
    return nomesDe(b).some((n) => na.includes(n));
  }
  // Fotos erradas: primeiro golpes do mesmo subgrupo, depois do mesmo grupo, depois qualquer um.
  function distratores(g, n) {
    const escolhidos = [];
    const camadas = [
      (x) => x.grupo === g.grupo && x.subgrupo === g.subgrupo,
      (x) => x.grupo === g.grupo,
      () => true,
    ];
    for (const filtro of camadas) {
      for (const c of embaralhar(GOLPES.filter(filtro))) {
        if (escolhidos.length >= n) return escolhidos;
        if (!conflita(c, g) && !escolhidos.some((e) => conflita(e, c))) escolhidos.push(c);
      }
    }
    return escolhidos;
  }

  function mostrarEscolher(g) {
    estado.opcoes = embaralhar([g].concat(distratores(g, N_OPCOES - 1)));
    $("nomePergunta").textContent = g.nome;
    $("opcoes").innerHTML = estado.opcoes.map((o, i) => `
      <button type="button" class="opcao-img" data-i="${i}" aria-label="Opção ${i + 1}">
        <span class="num">${i + 1}</span>
        <img src="${o.imagem}" alt="Opção ${i + 1}">
      </button>`).join("");
  }

  function escolher(i) {
    if (estado.respondido || estado.modo !== "escolher") return;
    const g = estado.atual;
    const certo = estado.opcoes[i] === g;
    $("opcoes").querySelectorAll(".opcao-img").forEach((b, j) => {
      b.disabled = true;
      if (estado.opcoes[j] === g) b.classList.add("certa");
      else if (j === i) b.classList.add("errada");
      else b.classList.add("apagada");
    });
    responder(certo ? "certo" : "errado");
  }

  function mostrarEscrever(g) {
    const img = $("imgGolpe");
    $("erroImg").hidden = true;
    img.hidden = false;
    img.src = g.imagem;
    img.className = g.fotos === 1 ? "unica" : "";

    const dica = $("dica");
    dica.hidden = !estado.salvo.dica;
    dica.textContent = `${g.grupo} · ${g.subgrupo}${g.obs ? " · " + g.obs : ""}`;

    $("inpResposta").value = "";
    $("inpResposta").disabled = false;
    $("btnVerificar").disabled = false;
    $("btnNaoSei").disabled = false;
    $("inpResposta").focus();
  }

  function proximo() {
    if (estado.fila.length === 0) return fim();
    estado.atual = estado.fila.shift();
    estado.respondido = false;
    estado.resultadoAtual = null;

    // Sorteia o tipo do cartão a cada aparição, entre os tipos ligados.
    const modos = estado.salvo.modos.length ? estado.salvo.modos : MODOS;
    estado.modo = modos[Math.floor(Math.random() * modos.length)];
    $("modoEscrever").hidden = estado.modo !== "escrever";
    $("modoEscolher").hidden = estado.modo !== "escolher";
    if (estado.modo === "escolher") mostrarEscolher(estado.atual);
    else mostrarEscrever(estado.atual);

    $("resultado").hidden = true;
    atualizarPlacar();
  }

  function registrar(golpe, certo) {
    const s = estado.salvo.stats[golpe.id] || { c: 0, e: 0 };
    if (certo) s.c++; else s.e++;
    estado.salvo.stats[golpe.id] = s;
    salvar();
  }

  function responder(resposta) {
    if (estado.respondido) return;
    estado.respondido = true;
    const g = estado.atual;
    estado.desfazer = {
      fila: estado.fila.slice(),
      temPasso: estado.passos.has(g.id),
      passo: estado.passos.get(g.id),
      acertos: estado.acertos,
      errosSessao: estado.errosSessao,
      estavaErrado: estado.errados.has(g.id),
      stat: estado.salvo.stats[g.id] ? Object.assign({}, estado.salvo.stats[g.id]) : null,
      resposta,
    };
    // No tipo "escolher" a resposta já chega avaliada ("certo"/"errado").
    aplicarResultado(estado.modo === "escolher" ? resposta : avaliar(resposta, g), resposta);
  }

  function reinserir(g, etapa) {
    const alvo = REVISAO[etapa] + Math.floor(Math.random() * (VARIACAO + 1));
    const pos = Math.min(estado.fila.length, alvo);
    estado.fila.splice(pos, 0, g);
    return pos;
  }

  // Decide se/quando o golpe volta. Retorna { volta: n } ou { fixado: true } ou {}.
  function agendar(g, certo) {
    if (!certo) {
      estado.errosSessao++;
      estado.errados.set(g.id, g);
      estado.passos.set(g.id, 0);
      return { volta: reinserir(g, 0) };
    }
    estado.acertos++;
    if (!estado.passos.has(g.id)) return {}; // acertou de primeira
    const etapa = estado.passos.get(g.id) + 1;
    if (etapa >= REVISAO.length) {
      estado.passos.delete(g.id);
      return { fixado: true };
    }
    estado.passos.set(g.id, etapa);
    return { volta: reinserir(g, etapa) };
  }

  function aplicarResultado(res, resposta, invertido) {
    const g = estado.atual;
    const certo = res !== "errado";
    estado.resultadoAtual = res;
    agendar(g, certo);
    registrar(g, certo);

    const box = $("resultado");
    box.className = "resultado " + res;
    box.hidden = false;
    $("veredito").textContent =
      invertido ? (certo ? "Marcado como acerto." : "Marcado como erro.") :
      estado.modo === "escolher" ? (certo ? "Correto!" : "Não — a foto certa está marcada em verde.") :
      res === "certo" ? "Correto!" :
      res === "quase" ? `Quase — você escreveu “${resposta}”. A grafia é:` :
      resposta ? `Não — você escreveu “${resposta}”. O certo é:` : "Resposta:";
    $("nomeCerto").textContent = g.nome;
    const outros = (g.aliases || []).length ? ` · também: ${g.aliases.join(", ")}` : "";
    $("metaCerto").textContent = `${g.grupo} · ${g.subgrupo}${g.obs ? " · " + g.obs : ""} · Faixa ${g.faixa} (${g.kyu}) · pág. ${g.pagina}${outros}`;

    const btnErrei = $("btnErrei");
    btnErrei.hidden = !!invertido || estado.modo === "escolher"; // escolha de foto não é ambígua
    btnErrei.textContent = certo ? "Na verdade eu errei" : "Na verdade eu acertei";

    $("inpResposta").disabled = true;
    $("btnVerificar").disabled = true;
    $("btnNaoSei").disabled = true;
    $("btnProximo").focus({ preventScroll: true });
    box.scrollIntoView({ block: "nearest", behavior: "smooth" });
    atualizarPlacar();
  }

  // "Na verdade eu errei/acertei": restaura o estado de antes da resposta e reaplica invertido.
  function inverterResultado() {
    const d = estado.desfazer;
    if (!d) return;
    const g = estado.atual;
    const eraCerto = estado.resultadoAtual !== "errado";
    estado.fila = d.fila;
    if (d.temPasso) estado.passos.set(g.id, d.passo); else estado.passos.delete(g.id);
    estado.acertos = d.acertos;
    estado.errosSessao = d.errosSessao;
    if (!d.estavaErrado) estado.errados.delete(g.id);
    if (d.stat) estado.salvo.stats[g.id] = d.stat; else delete estado.salvo.stats[g.id];
    estado.desfazer = null;
    aplicarResultado(eraCerto ? "errado" : "certo", d.resposta, true);
  }

  function fim() {
    estado.atual = null;
    mostrar("telaFim");
    const total = estado.acertos + estado.errosSessao;
    const pct = total ? Math.round((estado.acertos / total) * 100) : 0;
    $("resumoFim").textContent = `${estado.acertos} acertos e ${estado.errosSessao} erros em ${total} respostas (${pct}% de acerto).`;
    const errados = [...estado.errados.values()];
    $("listaErros").innerHTML = errados.length
      ? `<h3>Golpes que você errou pelo menos uma vez</h3><ul>${errados.map((g) =>
          `<li><img src="${g.imagem}" alt=""><span>${g.nome}</span></li>`).join("")}</ul>`
      : "<p>Nenhum erro. 🥋</p>";
    $("btnRevisarErros").hidden = errados.length === 0;
    atualizarPlacar();
  }

  // ---------- apostila (leitura de todos os golpes) ----------
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // Cada página da apostila virtual = uma página do PDF que tem golpes (1 a 3 golpes).
  const PAGINAS = [];
  for (const g of GOLPES) {
    const ult = PAGINAS[PAGINAS.length - 1];
    if (ult && ult.pagina === g.pagina) ult.golpes.push(g);
    else PAGINAS.push({ pagina: g.pagina, faixa: g.faixa, golpes: [g] });
  }
  const corDaFaixa = (nome) => (FAIXAS.find((f) => f.nome === nome) || {}).cor || "#999";
  let apMontada = false;

  function itemApostila(g, comFaixa) {
    const extra = [g.grupo, g.subgrupo, g.obs].filter(Boolean).map(esc).join(" · ");
    const faixa = comFaixa ? ` · <span class="bolinha" style="background:${corDaFaixa(g.faixa)}"></span> Faixa ${esc(g.faixa)}` : "";
    const tambem = (g.aliases || []).length ? `<p class="ap-alias">Também: ${g.aliases.map(esc).join(", ")}</p>` : "";
    return `
      <article class="ap-item">
        <div class="ap-cab">
          <h4>${esc(g.nome)}</h4>
          <span class="ap-pag">pág. ${g.pagina}</span>
        </div>
        <p class="ap-meta">${extra}${faixa}</p>
        <figure class="ap-foto"><img src="${g.imagem}" alt="${esc(g.nome)}"></figure>
        ${tambem}
      </article>`;
  }

  function pager(i) {
    const p = PAGINAS[i];
    return `
      <button type="button" data-ir="${i - 1}" ${i === 0 ? "disabled" : ""} aria-label="Página anterior">‹ Anterior</button>
      <span class="ap-pos"><b>${i + 1}</b> de ${PAGINAS.length}<small>pág. ${p.pagina} da apostila</small></span>
      <button type="button" data-ir="${i + 1}" ${i === PAGINAS.length - 1 ? "disabled" : ""} aria-label="Próxima página">Próxima ›</button>`;
  }

  function irParaPagina(i, rolar = true) {
    i = Math.max(0, Math.min(PAGINAS.length - 1, i));
    estado.salvo.apPagina = i;
    salvar();
    const p = PAGINAS[i];
    const f = FAIXAS.find((x) => x.nome === p.faixa);
    const total = PAGINAS.filter((x) => x.faixa === p.faixa);
    const ordem = total.indexOf(p) + 1;
    $("listaApostila").innerHTML = `
      <section class="ap-faixa" style="--cor-faixa:${f.cor}">
        <h2><span class="bolinha" style="background:${f.cor}"></span>Faixa ${f.nome}
          <small>${p.golpes[0].kyu} · página ${ordem} de ${total.length} da faixa</small></h2>
        ${p.golpes.map((g) => itemApostila(g, false)).join("")}
      </section>`;
    $("pagerTopo").innerHTML = pager(i);
    $("pagerBase").innerHTML = pager(i);
    $("pagerTopo").hidden = $("pagerBase").hidden = false;
    $("apVazio").hidden = true;
    const nav = $("navApostila");
    for (const c of nav.querySelectorAll(".chip")) c.classList.toggle("ativo", c.dataset.faixa === p.faixa);
    const ativo = nav.querySelector(".ativo");
    if (ativo) nav.scrollLeft = ativo.offsetLeft - nav.offsetLeft - (nav.clientWidth - ativo.offsetWidth) / 2;
    // pré-carrega as fotos da próxima página para a troca ser instantânea
    const prox = PAGINAS[i + 1];
    if (prox) for (const g of prox.golpes) new Image().src = g.imagem;
    if (rolar) $("telaApostila").scrollIntoView({ block: "start" });
  }

  function montarApostila() {
    if (apMontada) return;
    apMontada = true;
    $("navApostila").innerHTML = FAIXAS.map((f) => `
      <button type="button" class="chip" data-faixa="${f.nome}">
        <span class="bolinha" style="background:${f.cor}"></span>${f.nome}
      </button>`).join("");
  }

  function filtrarApostila() {
    const q = normalizar($("buscaApostila").value);
    if (!q) return irParaPagina(estado.salvo.apPagina || 0, false);
    // com busca: todos os resultados numa lista só, sem paginação
    const achados = GOLPES.filter((g) => nomesDe(g).some((n) => n.includes(q)));
    $("listaApostila").innerHTML = achados.length
      ? `<p class="ap-resultados">${achados.length} ${achados.length === 1 ? "golpe encontrado" : "golpes encontrados"}</p>` +
        achados.map((g) => itemApostila(g, true)).join("")
      : "";
    $("apVazio").hidden = achados.length > 0;
    $("pagerTopo").hidden = $("pagerBase").hidden = true;
    for (const c of $("navApostila").querySelectorAll(".chip")) c.classList.remove("ativo");
  }

  function abrirApostila() {
    montarApostila();
    $("buscaApostila").value = "";
    irParaPagina(estado.salvo.apPagina || 0, false);
    mostrar("telaApostila");
    $("placar").hidden = true;
    history.pushState({ apostila: true }, "");
    window.scrollTo(0, 0);
  }
  function fecharApostila() {
    mostrar("telaConfig");
  }

  $("btnApostila").addEventListener("click", abrirApostila);
  $("btnFecharApostila").addEventListener("click", () => {
    if (history.state && history.state.apostila) history.back(); else fecharApostila();
  });
  // botão "voltar" do celular fecha a apostila em vez de sair do app
  window.addEventListener("popstate", () => { if (!$("telaApostila").hidden) fecharApostila(); });
  $("buscaApostila").addEventListener("input", filtrarApostila);
  $("navApostila").addEventListener("click", (e) => {
    const b = e.target.closest("[data-faixa]");
    if (!b) return;
    $("buscaApostila").value = "";
    irParaPagina(PAGINAS.findIndex((p) => p.faixa === b.dataset.faixa));
  });
  for (const id of ["pagerTopo", "pagerBase"]) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("[data-ir]");
      if (b && !b.disabled) irParaPagina(Number(b.dataset.ir));
    });
  }
  const apPaginando = () => !$("telaApostila").hidden && !$("pagerTopo").hidden && $("zoom").hidden;
  // setas do teclado (fora do campo de busca)
  document.addEventListener("keydown", (e) => {
    if (!apPaginando() || e.target === $("buscaApostila")) return;
    const atual = estado.salvo.apPagina || 0;
    if (e.key === "ArrowRight") irParaPagina(atual + 1);
    else if (e.key === "ArrowLeft") irParaPagina(atual - 1);
  });
  // deslizar o dedo para os lados troca de página
  let toque = null;
  $("listaApostila").addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    toque = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  $("listaApostila").addEventListener("touchend", (e) => {
    if (!toque || !apPaginando()) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - toque.x, dy = t.clientY - toque.y;
    toque = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      irParaPagina((estado.salvo.apPagina || 0) + (dx < 0 ? 1 : -1));
    }
  });
  $("listaApostila").addEventListener("click", (e) => {
    const img = e.target.closest(".ap-foto img");
    if (!img) return;
    $("imgZoom").src = img.getAttribute("src");
    $("zoom").hidden = false;
  });

  // ---------- eventos ----------
  $("foto").addEventListener("click", () => {
    const img = $("imgGolpe");
    if (img.hidden || !img.getAttribute("src")) return;
    $("imgZoom").src = img.getAttribute("src");
    $("zoom").hidden = false;
  });
  $("zoom").addEventListener("click", () => { $("zoom").hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("zoom").hidden = true; });

  $("imgGolpe").addEventListener("error", () => {
    const img = $("imgGolpe");
    img.hidden = true;
    const aviso = $("erroImg");
    aviso.hidden = false;
    aviso.textContent = `Não foi possível carregar a imagem “${img.getAttribute("src")}”. ` +
      "Recarregue a página (Ctrl+F5) e confira se a pasta imagens/ está ao lado do index.html.";
  });
  $("filtroFaixa").addEventListener("change", () => { lerFiltros(); atualizarContagem(); });
  $("filtroGrupo").addEventListener("change", () => { lerFiltros(); atualizarContagem(); });
  $("filtroModo").addEventListener("change", () => { lerFiltros(); atualizarContagem(); });
  $("opcoes").addEventListener("click", (e) => {
    const b = e.target.closest(".opcao-img");
    if (b) escolher(Number(b.dataset.i));
  });
  document.addEventListener("keydown", (e) => {
    if ($("telaCartao").hidden || estado.modo !== "escolher" || estado.respondido) return;
    const n = Number(e.key);
    if (n >= 1 && n <= estado.opcoes.length) escolher(n - 1);
  });
  $("optDica").addEventListener("change", lerFiltros);
  $("optErros").addEventListener("change", lerFiltros);
  $("btnIniciar").addEventListener("click", () => { lerFiltros(); iniciar(selecionados()); });

  $("formResposta").addEventListener("submit", (e) => { e.preventDefault(); responder($("inpResposta").value); });
  $("btnNaoSei").addEventListener("click", () => responder(""));
  $("btnProximo").addEventListener("click", proximo);
  $("btnErrei").addEventListener("click", inverterResultado);
  $("btnEncerrar").addEventListener("click", () => { estado.fila = []; fim(); });

  $("btnRevisarErros").addEventListener("click", () => iniciar([...estado.errados.values()]));
  $("btnVoltar").addEventListener("click", () => { $("placar").hidden = true; mostrar("telaConfig"); montarChips(); });

  // ---------- app instalável (PWA) ----------
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Service worker não registrado:", e));
  }
  let pedidoInstalacao = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    pedidoInstalacao = e;
    $("btnInstalar").hidden = false;
  });
  $("btnInstalar").addEventListener("click", async () => {
    if (!pedidoInstalacao) return;
    pedidoInstalacao.prompt();
    await pedidoInstalacao.userChoice;
    pedidoInstalacao = null;
    $("btnInstalar").hidden = true;
  });
  window.addEventListener("appinstalled", () => { $("btnInstalar").hidden = true; });

  montarChips();
})();
