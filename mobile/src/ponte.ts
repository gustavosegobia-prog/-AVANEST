/**
 * A ponte: o JavaScript que o app injeta no site ANTES de a página carregar.
 *
 * O site já funciona no iPhone, mas conta com coisas que o Safari tem e o
 * WebView de um app não tem:
 *
 *  - `navigator.share` com arquivo. É por ele que a ficha, a escala e os
 *    documentos viram PDF e chegam ao menu de compartilhar (pdf-da-ficha.ts,
 *    plantoes.tsx). Aqui ele passa a abrir o menu de compartilhar NATIVO, que
 *    tem Imprimir, Salvar em Arquivos, WhatsApp e e-mail.
 *  - Download por `<a download>` (planilhas, CSV, PDF). Dentro de um app o
 *    clique não faz nada; aqui o arquivo vai para o mesmo menu nativo.
 *  - `window.print()`. No WebView não abre nada; aqui abre a impressão nativa.
 *
 * E conta ao site que ele está "instalado" (display-mode: standalone), que é a
 * verdade: o site já trata esse caso — usa o compartilhar em vez de abrir abas
 * e não mostra o convite de "Adicionar à Tela de Início".
 *
 * As rotas de compra (config.ts) são conferidas também aqui, porque o Next
 * troca de página sem recarregar (history.pushState) e o app não veria.
 *
 * O código abaixo roda DENTRO da página, no WebKit do aparelho: JavaScript
 * simples, sem import, sem TypeScript. Cada pedido ao app leva um id; o app
 * responde chamando `window.AvanestApp.responder(id, erro)`.
 */

export type MensagemDoSite =
  | { tipo: "arquivo"; id: string; nome: string; mime: string; base64: string }
  | { tipo: "texto"; id: string; titulo: string; texto: string; url: string }
  | { tipo: "imprimir"; id: string; html: string }
  | { tipo: "rota-fora"; url: string }
  | { tipo: "erro"; mensagem: string; detalhe?: string };

export function ponte({ plataforma, versao, rotasFora }: {
  plataforma: string;
  versao: string;
  /** As rotas de compra (ROTAS_FORA_DO_APP, em config.ts). */
  rotasFora: readonly string[];
}): string {
  const config = JSON.stringify({ plataforma, versao, rotasFora });
  return `(function () {
  if (window.AvanestApp) return;
  var CONFIG = ${config};

  function enviar(msg) {
    try { window.ReactNativeWebView.postMessage(JSON.stringify(msg)); } catch (e) {}
  }

  var pendentes = {};
  var sequencia = 0;
  function pedir(msg) {
    return new Promise(function (resolve, reject) {
      var id = String(++sequencia);
      pendentes[id] = { resolve: resolve, reject: reject };
      msg.id = id;
      enviar(msg);
    });
  }

  window.AvanestApp = {
    nativo: true,
    plataforma: CONFIG.plataforma,
    versao: CONFIG.versao,
    responder: function (id, erro) {
      var p = pendentes[id];
      if (!p) return;
      delete pendentes[id];
      if (erro) {
        var e = new Error(erro.mensagem || erro.nome || "Erro");
        e.name = erro.nome || "Error";
        p.reject(e);
      } else {
        p.resolve();
      }
    }
  };

  // ---------------------------------------------------------------------
  // "Instalado": o app é o AVANEST na tela de início.
  // ---------------------------------------------------------------------
  try {
    Object.defineProperty(navigator, "standalone", { configurable: true, get: function () { return true; } });
  } catch (e) {}
  var matchMediaOriginal = window.matchMedia;
  if (matchMediaOriginal) {
    window.matchMedia = function (consulta) {
      if (/display-mode\\s*:\\s*standalone/.test(String(consulta))) {
        return {
          matches: true, media: String(consulta), onchange: null,
          addListener: function () {}, removeListener: function () {},
          addEventListener: function () {}, removeEventListener: function () {},
          dispatchEvent: function () { return false; }
        };
      }
      return matchMediaOriginal.apply(window, arguments);
    };
  }

  // ---------------------------------------------------------------------
  // Arquivos: Blob -> base64 -> app.
  // ---------------------------------------------------------------------
  function paraBase64(blob) {
    return new Promise(function (resolve, reject) {
      var leitor = new FileReader();
      leitor.onload = function () {
        var s = String(leitor.result);
        resolve(s.slice(s.indexOf(",") + 1));
      };
      leitor.onerror = function () { reject(leitor.error); };
      leitor.readAsDataURL(blob);
    });
  }
  function enviarArquivo(blob, nome, mime) {
    return paraBase64(blob).then(function (base64) {
      return pedir({
        tipo: "arquivo",
        nome: nome || "arquivo",
        mime: mime || blob.type || "application/octet-stream",
        base64: base64
      });
    });
  }

  // Os endereços blob: ficam guardados até um minuto depois de revogados. O
  // site revoga logo depois do clique, e a leitura do arquivo aqui é
  // assíncrona: sem isso, o arquivo sumiria antes de chegar ao app.
  var blobs = new Map();
  var criarUrl = URL.createObjectURL;
  var revogarUrl = URL.revokeObjectURL;
  URL.createObjectURL = function (obj) {
    var u = criarUrl.call(URL, obj);
    if (obj instanceof Blob) blobs.set(u, obj);
    return u;
  };
  URL.revokeObjectURL = function (u) {
    setTimeout(function () { blobs.delete(u); revogarUrl.call(URL, u); }, 60000);
  };

  function nomeDoEndereco(endereco) {
    try {
      var parte = new URL(endereco, location.href).pathname.split("/").pop();
      if (parte && !/^[0-9a-f-]{36}$/i.test(parte)) return decodeURIComponent(parte);
    } catch (e) {}
    return "arquivo";
  }

  function baixar(endereco, nome) {
    var guardado = blobs.get(endereco);
    var obter = guardado
      ? Promise.resolve(guardado)
      : fetch(endereco, { credentials: "include" }).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.blob();
        });
    return obter
      .then(function (blob) { return enviarArquivo(blob, nome || nomeDoEndereco(endereco), blob.type); })
      .catch(function (e) {
        enviar({ tipo: "erro", mensagem: "Não foi possível abrir o arquivo.", detalhe: String(e) });
      });
  }

  function ehDownload(a) {
    if (!a || !a.href) return false;
    return a.hasAttribute("download") || /^(blob|data):/.test(a.href);
  }

  // Link criado no código e clicado por a.click() — nem sempre está na página,
  // então o clique não chegaria ao ouvinte do documento.
  var clicarOriginal = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (ehDownload(this)) { baixar(this.href, this.getAttribute("download")); return; }
    return clicarOriginal.apply(this, arguments);
  };
  // Link tocado pela pessoa.
  document.addEventListener("click", function (evento) {
    var alvo = evento.target;
    var a = alvo && alvo.closest ? alvo.closest("a") : null;
    if (!ehDownload(a)) return;
    evento.preventDefault();
    evento.stopPropagation();
    baixar(a.href, a.getAttribute("download"));
  }, true);

  // Aba nova com um arquivo gerado na página: vai para o menu nativo.
  var abrirOriginal = window.open;
  window.open = function (endereco) {
    if (endereco && /^(blob|data):/.test(String(endereco))) {
      baixar(String(endereco), null);
      return null;
    }
    return abrirOriginal.apply(window, arguments);
  };

  // ---------------------------------------------------------------------
  // Compartilhar: o menu nativo do aparelho.
  // ---------------------------------------------------------------------
  function temArquivos(dados) { return !!(dados && dados.files && dados.files.length); }
  try {
    Object.defineProperty(navigator, "canShare", {
      configurable: true, writable: true,
      value: function (dados) {
        return !!dados && (temArquivos(dados) || !!dados.url || !!dados.text || !!dados.title);
      }
    });
    Object.defineProperty(navigator, "share", {
      configurable: true, writable: true,
      value: function (dados) {
        if (!dados) return Promise.reject(new TypeError("Nada para compartilhar."));
        if (temArquivos(dados)) {
          var f = dados.files[0];
          return enviarArquivo(f, f.name, f.type);
        }
        var url = "";
        try { url = dados.url ? new URL(dados.url, location.href).href : ""; } catch (e) {}
        return pedir({ tipo: "texto", titulo: dados.title || "", texto: dados.text || "", url: url });
      }
    });
  } catch (e) {}

  // ---------------------------------------------------------------------
  // Imprimir: uma cópia da página, como está agora, vai para a impressão nativa.
  // ---------------------------------------------------------------------
  function retratoDaPagina() {
    var copia = document.documentElement.cloneNode(true);
    // O que está desenhado em <canvas> (gráficos) não sai no HTML: vira imagem.
    var telas = document.querySelectorAll("canvas");
    var telasCopia = copia.querySelectorAll("canvas");
    for (var i = 0; i < telas.length && i < telasCopia.length; i++) {
      try {
        var img = document.createElement("img");
        img.src = telas[i].toDataURL("image/png");
        img.setAttribute("style", telas[i].getAttribute("style") || "");
        img.className = telas[i].className;
        img.width = telas[i].clientWidth || telas[i].width;
        img.height = telas[i].clientHeight || telas[i].height;
        telasCopia[i].parentNode.replaceChild(img, telasCopia[i]);
      } catch (e) {}
    }
    // O valor digitado nos campos não é atributo, e a cópia o perderia.
    var campos = document.querySelectorAll("input, textarea, select");
    var camposCopia = copia.querySelectorAll("input, textarea, select");
    for (var j = 0; j < campos.length && j < camposCopia.length; j++) {
      var c = campos[j], cc = camposCopia[j];
      if (c.tagName === "TEXTAREA") { cc.textContent = c.value; }
      else if (c.tagName === "SELECT") {
        for (var k = 0; k < c.options.length; k++) {
          if (c.options[k].selected) cc.options[k].setAttribute("selected", "");
          else cc.options[k].removeAttribute("selected");
        }
      }
      else if (c.type === "checkbox" || c.type === "radio") {
        if (c.checked) cc.setAttribute("checked", ""); else cc.removeAttribute("checked");
      }
      else { cc.setAttribute("value", c.value); }
    }
    var scripts = copia.querySelectorAll("script, noscript");
    for (var s = 0; s < scripts.length; s++) scripts[s].parentNode.removeChild(scripts[s]);
    var cabeca = copia.querySelector("head");
    if (cabeca) {
      var base = document.createElement("base");
      base.href = location.href;
      cabeca.insertBefore(base, cabeca.firstChild);
    }
    return "<!DOCTYPE html>" + copia.outerHTML;
  }
  window.print = function () {
    try { window.dispatchEvent(new Event("beforeprint")); } catch (e) {}
    var html;
    try { html = retratoDaPagina(); } catch (e) { html = "<!DOCTYPE html>" + document.documentElement.outerHTML; }
    pedir({ tipo: "imprimir", html: html })
      .catch(function () {})
      .then(function () { try { window.dispatchEvent(new Event("afterprint")); } catch (e) {} });
  };

  // ---------------------------------------------------------------------
  // Rotas de compra: fora do app.
  // ---------------------------------------------------------------------
  function foraDoApp(endereco) {
    try {
      var u = new URL(endereco, location.href);
      var caminho = u.pathname.replace(/\\/+$/, "") || "/";
      for (var i = 0; i < CONFIG.rotasFora.length; i++) {
        var r = CONFIG.rotasFora[i];
        if (caminho === r || caminho.indexOf(r + "/") === 0) return true;
      }
      return caminho === "/criar-conta" && u.searchParams.has("plano");
    } catch (e) { return false; }
  }
  function conferirRota() {
    if (foraDoApp(location.href)) enviar({ tipo: "rota-fora", url: location.href });
  }
  ["pushState", "replaceState"].forEach(function (metodo) {
    var original = history[metodo];
    history[metodo] = function () {
      var r = original.apply(this, arguments);
      conferirRota();
      return r;
    };
  });
  window.addEventListener("popstate", conferirRota);
  conferirRota();
})();
true;`;
}
