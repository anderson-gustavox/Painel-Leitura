'use strict';
// Ilhas e estantes: leitor contínuo de ISBN pela câmera (sem botão entre um livro e outro).
// Usa o leitor nativo do navegador quando ele lê EAN-13; senão, vendor/zxing-reader.js (num Worker, se der).
// Testes: python tests/ilhas_leitor.py
window.IlhasLeitor = (() => {
  const AQUI = (document.currentScript && document.currentScript.src) || new URL('js/ilhas-leitor.js', document.baseURI).href;
  const VENDOR = new URL('../vendor/zxing-reader.js' + new URL(AQUI).search, AQUI).href;
  const espera = ms => new Promise(ok => setTimeout(ok, ms));
  const comPrazo = (p, ms) => { let t; return Promise.race([p, new Promise((ok, no) => { t = setTimeout(() => no(new Error('sem resposta')), ms); })]).finally(() => clearTimeout(t)); };

  /* ---------- quando avisar (função pura: o relógio vem de fora) ---------- */
  // quadro(codigos, t): codigos = [{isbn, tam, dist, quadros}] vistos no quadro (tam = comprimento do código; dist =
  // distância até o centro; quadros = em quantos precisa aparecer); t = hora em ms. Devolve o ISBN a avisar agora, ou null.
  // 1. Um ISBN já avisado só volta a valer depois de AUSENTE ms sem aparecer.
  // 2. Dois códigos no quadro: vale o maior (livro mais perto da câmera); com tamanho parecido, o mais central.
  // 3. O que perdeu a disputa, ou é bem menor que o livro lido há pouco, está ao fundo: só vale depois de ficar
  //    FUNDO ms sozinho. Assim uma falha de um quadro no livro da frente não conta o livro de trás.
  // 4. Leitura sem firmeza (código borrado) só vale se o mesmo ISBN se repetir em `quadros` quadros, com até CONFIRMA ms entre eles:
  //    código borrado às vezes vira outro número que também passa no dígito verificador.
  function criarFiltro({ausente = 1500, fundo = 250, confirma = 500, menor = 0.6, parecido = 0.8} = {}) {
    const avisados = new Map(), perdeu = new Map(), duvida = new Map();
    let ultimo = null; // último livro principal: {isbn, tam, t}
    return {
      quadro(codigos, t) {
        for (const [i, v] of avisados) if (t - v > ausente) avisados.delete(i);
        for (const [i, v] of perdeu) if (t - v > fundo) perdeu.delete(i);
        for (const [i, v] of duvida) if (t - v.t > confirma) duvida.delete(i);
        if (!codigos.length) return null;
        const maior = Math.max(...codigos.map(c => c.tam));
        const c = codigos.filter(x => x.tam >= maior * parecido).sort((a, b) => a.dist - b.dist)[0];
        codigos.forEach(x => {
          if (avisados.has(x.isbn)) avisados.set(x.isbn, t);
          if (x.isbn !== c.isbn) perdeu.set(x.isbn, t);
        });
        const atras = perdeu.has(c.isbn) || (ultimo && ultimo.isbn !== c.isbn && t - ultimo.t <= fundo && c.tam < ultimo.tam * menor);
        if (atras) return null;
        if (!avisados.has(c.isbn)) {
          const n = ((duvida.get(c.isbn) || {}).n || 0) + 1;
          if (n < c.quadros) { duvida.set(c.isbn, {n, t}); return null; }
          duvida.delete(c.isbn);
        }
        ultimo = {isbn: c.isbn, tam: c.tam, t};
        if (avisados.has(c.isbn)) return null;
        avisados.set(c.isbn, t);
        return c.isbn;
      },
      esquecer(isbn) { avisados.delete(isbn); },
      limpar() { avisados.clear(); perdeu.clear(); duvida.clear(); ultimo = null; },
    };
  }

  /* ---------- leitores de imagem: ler(video, n) -> [{texto, pontos, linhas?}] ---------- */
  // etiqueta: lê a etiqueta da ilha ou estante (Code 128) em vez do código do livro.
  async function criarNativo() {
    if (!('BarcodeDetector' in window)) return null;
    try {
      if (!(await comPrazo(BarcodeDetector.getSupportedFormats(), 2000)).includes('ean_13')) return null;
      const det = new BarcodeDetector({formats: ['ean_13']});
      // O nativo é rápido no quadro inteiro e já lê em qualquer direção: não precisa de recorte.
      return {nome: 'nativo', ler: async v => (await comPrazo(det.detect(v), 2500)).map(r => {
        const b = r.boundingBox || {x: 0, y: 0, width: 0, height: 0};
        const caixa = [{x: b.x, y: b.y}, {x: b.x + b.width, y: b.y}, {x: b.x + b.width, y: b.y + b.height}, {x: b.x, y: b.y + b.height}];
        return {texto: r.rawValue, pontos: r.cornerPoints && r.cornerPoints.length === 4 ? r.cornerPoints : caixa};
      })};
    } catch (e) { return null; }
  }

  // Devolve decodificar(ImageData, realce) rodando num Worker.
  function motorWorker() {
    return new Promise((ok, no) => {
      const w = new Worker(VENDOR), pend = new Map();
      let n = 0, morto = false;
      const cair = e => { if (morto) return; morto = true; clearTimeout(prazo); w.terminate(); pend.forEach(p => p.no(e)); pend.clear(); no(e); };
      const prazo = setTimeout(() => cair(new Error('Worker sem resposta')), 20000);
      w.onerror = e => { if (e.preventDefault) e.preventDefault(); cair(new Error('Worker: ' + (e.message || 'não abriu'))); };
      w.onmessage = ({data: m}) => {
        if ('pronto' in m) {
          if (!m.pronto) return cair(new Error(m.erro));
          clearTimeout(prazo);
          return ok((img, realce, etiqueta) => comPrazo(new Promise((ok2, no2) => {
            if (morto) return no2(new Error('Worker encerrado'));
            pend.set(++n, {ok: ok2, no: no2});
            w.postMessage({id: n, dados: img.data.buffer, w: img.width, h: img.height, realce, etiqueta}, [img.data.buffer]);
          }), 4000).catch(e => { cair(e); throw e; }));
        }
        const p = pend.get(m.id); pend.delete(m.id);
        if (p) m.erro ? p.no(new Error(m.erro)) : p.ok(m.r);
      };
    });
  }
  // Reserva na própria página (aberta por dois cliques, navegador que barra Worker).
  function motorPagina() {
    return new Promise((ok, no) => {
      const pronto = () => LeitorZXing.preparar().then(() => ok(LeitorZXing.ler), no);
      if (window.LeitorZXing) return pronto();
      const s = document.createElement('script');
      s.src = VENDOR; s.onload = pronto; s.onerror = () => { s.remove(); no(new Error('vendor/zxing-reader.js não carregou')); };
      document.head.append(s);
    });
  }
  let motorP = null; // um só para a página toda; erro não fica guardado
  const motor = () => motorP || (motorP = motorWorker().catch(motorPagina).catch(e => { motorP = null; throw e; }));

  async function criarZXing(etiqueta) {
    let ler = await motor();
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently: true});
    return {nome: 'zxing', async ler(v, n) {
      const W = v.videoWidth, H = v.videoHeight, lado = Math.round(Math.min(W, H) * 0.75);
      // Rodízio de 4: centro, centro realçado (livro perto demais, fora de foco), quadro inteiro, centro realçado.
      // Etiqueta: sempre realçada (sem realce a da loja não é lida); centro, quadro inteiro e centro ampliado (mais longe).
      const inteiro = etiqueta ? n % 3 === 1 : n % 4 === 2, r = inteiro ? {x: 0, y: 0, w: W, h: H} : {x: (W - lado) >> 1, y: (H - lado) >> 1, w: lado, h: lado};
      const k = etiqueta && n % 3 === 2 ? Math.min(2, 1620 / lado) : Math.min(1, 1920 / Math.max(r.w, r.h)), w = Math.round(r.w * k), h = Math.round(r.h * k);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      cx.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, w, h);
      const img = cx.getImageData(0, 0, w, h);
      let achados;
      try { achados = await ler(img, etiqueta || n % 2 === 1, etiqueta); } catch (e) { motorP = null; ler = await motor(); throw e; }
      return achados.map(a => ({...a, pontos: a.pontos.map(p => ({x: r.x + p.x / k, y: r.y + p.y / k}))}));
    }};
  }

  // Nos testes com imagem borrada, toda leitura errada do zxing teve menos de 15 linhas de acordo.
  // Firme vale na hora; borrada precisa de 3 quadros; o leitor nativo não informa as linhas: 2 quadros.
  const quadrosPara = linhas => linhas === undefined ? 2 : linhas >= 15 ? 1 : 3;
  // Só ISBN válido entra; o complemento de 2 ou 5 dígitos, se vier colado, é descartado.
  function medir(achados, W, H, etiqueta) {
    const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    return achados.map(a => {
      const s = String(a.texto || ''), isbn = etiqueta ? s.trim() : IlhasCore.isbnValido(/^(\d{15}|\d{18})$/.test(s) ? s.slice(0, 13) : s), p = a.pontos;
      const meio = {x: p.reduce((t, q) => t + q.x, 0) / 4, y: p.reduce((t, q) => t + q.y, 0) / 4};
      return {isbn, quadros: etiqueta ? (a.linhas >= 4 ? 1 : 2) : quadrosPara(a.linhas), tam: Math.max(d(p[0], p[1]), d(p[1], p[2])), dist: d(meio, {x: W / 2, y: H / 2})};
    }).filter(c => c.isbn);
  }

  /* ---------- câmera ---------- */
  const politica = document.featurePolicy;
  const podeCamera = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && (!politica || politica.allowsFeature('camera'));
  function explicar(e) {
    if (!window.isSecureContext) return 'A câmera só funciona no endereço seguro do painel, que começa com https. Abra o painel por ele.';
    const n = (e && e.name) || '';
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'O navegador não tem permissão para usar a câmera. Toque no ícone ao lado do endereço, permita a câmera e tente de novo.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Não encontrei câmera neste aparelho. Digite o ISBN ou use o leitor de código de barras.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'A câmera está em uso por outro aplicativo. Feche o outro aplicativo e tente de novo.';
    if (n === 'SemLeitor') return 'Não consegui carregar o leitor de código de barras. Confira a internet e tente de novo.';
    if (!podeCamera) return 'Este navegador não deixa usar a câmera aqui. Abra o painel no Chrome ou no Safari.';
    return 'Não consegui abrir a câmera. Feche esta página, abra de novo e tente outra vez.';
  }

  // etiqueta: true lê a etiqueta do lugar; aoLer recebe o texto dela em vez do ISBN.
  function criar({video, aoLer, aoEstado, etiqueta = false}) {
    const filtro = criarFiltro(etiqueta ? {confirma: 1500} : {});
    let quer = false;      // a pessoa quer a câmera ligada (continua true com a aba escondida)
    let vez = 0;           // muda a cada abrir/soltar: o que for de uma vez antiga se descarta sozinho
    let stream = null, trava = null, leitor = null, luz = false, quedas = 0;
    let fim = null;        // promessa devolvida por iniciar()

    const estado = (e, m) => { try { if (aoEstado) aoEstado(e, m || ''); } catch (x) { console.error(x); } };
    const trilha = () => stream && stream.getVideoTracks()[0];
    const capaz = () => { const t = trilha(); try { return (t && t.getCapabilities && t.getCapabilities()) || {}; } catch (e) { return {}; } };
    const concluir = v => { if (fim) { fim.ok(v); fim = null; } };

    function soltar() {
      vez++;
      if (stream) stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
      if (stream && video.srcObject === stream) video.srcObject = null;
      stream = null;
      if (trava) { trava.release().catch(() => {}); trava = null; }
    }
    function falhar(e) { console.warn('Câmera:', e); quer = false; soltar(); estado('erro', explicar(e)); concluir(false); }

    async function pegarTrava(minha) {
      try { const t = await navigator.wakeLock.request('screen'); if (minha === vez) trava = t; else t.release().catch(() => {}); } catch (e) {}
    }
    // Foco contínuo e lanterna vão sempre juntos: cada applyConstraints apaga o anterior.
    async function ajustar(t, ligar) {
      const c = capaz(), a = {};
      if ((c.focusMode || []).includes('continuous')) a.focusMode = 'continuous';
      if (c.torch) a.torch = ligar;
      if (Object.keys(a).length) await t.applyConstraints({advanced: [a]});
    }

    async function pedirCamera(minha) {
      const pedido = {audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1920}, height: {ideal: 1080}, frameRate: {ideal: 30}}};
      for (let i = 0; ; i++) {
        try { return await navigator.mediaDevices.getUserMedia(pedido); } catch (e) {
          // Logo depois de trocar de aplicativo a câmera pode demorar um instante para ficar livre.
          if (!/NotReadable|Abort/.test(e.name) || i >= 3 || minha !== vez) throw e;
          await espera(300 * (i + 1));
          if (minha !== vez) throw e;
        }
      }
    }

    async function abrir(aviso) {
      soltar();
      const minha = vez;
      estado('abrindo', aviso || 'Abrindo a câmera…');
      try {
        if (!podeCamera) throw new Error('sem câmera');
        const lp = leitor ? Promise.resolve(leitor) : (etiqueta ? Promise.resolve(null) : criarNativo()).then(n => n || criarZXing(etiqueta)).catch(e => { console.warn(e); throw Object.assign(new Error('leitor'), {name: 'SemLeitor'}); });
        lp.catch(() => {});
        const s = await pedirCamera(minha);
        if (minha !== vez) { s.getTracks().forEach(t => t.stop()); return; }
        stream = s;
        const t = trilha();
        t.onended = () => { if (minha === vez) reabrir(); };
        video.muted = true; video.autoplay = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
        video.srcObject = s;
        await comPrazo(video.play(), 8000).catch(e => { if (minha === vez && video.paused) throw e; });
        pegarTrava(minha);
        ajustar(t, luz).catch(() => {});
        const l = await lp;
        if (minha !== vez) return;
        leitor = l;
        estado('lendo', 'Aponte a câmera para o código de barras.');
        concluir(true);
        if (minha === vez) laco(minha);
      } catch (e) { if (minha === vez) falhar(e); }
    }
    // O sistema tirou a câmera (ligação, outro aplicativo) ou a imagem congelou.
    async function reabrir() {
      soltar();
      const minha = vez;
      if (++quedas > 5) return falhar({name: 'NotReadableError'});
      estado('abrindo', 'A câmera parou. Abrindo de novo…');
      await espera(Math.min(300 * 2 ** (quedas - 1), 3000));
      if (minha === vez && quer && !document.hidden) abrir('A câmera parou. Abrindo de novo…');
    }

    // Espera um quadro novo; o prazo cobre navegador sem requestVideoFrameCallback ou vídeo parado.
    const proximoQuadro = () => new Promise(ok => {
      if (!video.requestVideoFrameCallback) return setTimeout(ok, 33);
      let id = 0;
      const t = setTimeout(() => { video.cancelVideoFrameCallback(id); ok(); }, 400);
      id = video.requestVideoFrameCallback(() => { clearTimeout(t); ok(); });
    });

    // Um quadro por vez: só pede o próximo depois de terminar este, então nada acumula.
    async function laco(minha) {
      let n = 0, erros = 0, tempo = -1, andou = performance.now(), bons = 0;
      while (minha === vez) {
        await proximoQuadro();
        if (minha !== vez) return;
        const agora = performance.now();
        if (video.currentTime !== tempo) { tempo = video.currentTime; andou = agora; if (++bons === 60) quedas = 0; }
        else if (agora - andou > 4000) return reabrir();
        else continue;
        if (!video.videoWidth || video.readyState < 2) continue;
        let achados;
        try { achados = await leitor.ler(video, n++); erros = 0; } catch (e) {
          if (minha !== vez) return;
          if (++erros < 4) { await espera(50); continue; }
          // O leitor nativo falhou várias vezes seguidas: troca pelo zxing sem fechar a câmera.
          console.warn('Leitor ' + leitor.nome + ' falhou:', e);
          if (leitor.nome === 'zxing') { leitor = null; return falhar({name: 'SemLeitor'}); }
          try { const z = await criarZXing(etiqueta); leitor = z; erros = 0; } catch (x) { if (minha === vez) falhar({name: 'SemLeitor'}); return; }
          continue;
        }
        if (minha !== vez) return;
        const isbn = filtro.quadro(medir(achados, video.videoWidth, video.videoHeight, etiqueta), performance.now());
        if (isbn) try { aoLer(isbn); } catch (e) { console.error(e); }
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (!quer) return;
      if (document.hidden) soltar(); else { quedas = 0; abrir(); }
    });

    return {
      // true quando começou a ler; false se deu erro (aoEstado explica) ou se parou antes de abrir.
      iniciar() {
        if (quer) return fim ? fim.p : Promise.resolve(true);
        quer = true; quedas = 0; filtro.limpar();
        fim = {}; fim.p = new Promise(ok => { fim.ok = ok; });
        const p = fim.p;
        if (!document.hidden) abrir(); // escondida: abre quando a aba voltar
        return p;
      },
      parar() {
        if (!quer) return;
        quer = false; luz = false; soltar(); estado('parado', ''); concluir(false);
      },
      get ativo() { return quer; },
      get temLanterna() { return !!capaz().torch; },
      // Devolve se a lanterna ficou como pedido.
      async lanterna(ligar) {
        const t = trilha();
        if (!t || !capaz().torch) return false;
        try { await ajustar(t, !!ligar); luz = !!ligar; return true; } catch (e) { return false; }
      },
      // O próximo quadro com este ISBN volta a avisar, sem esperar o livro sair da frente.
      esquecer(isbn) { filtro.esquecer(isbn); },
      get motor() { return leitor ? leitor.nome : ''; },
    };
  }

  return {podeCamera, criar, criarFiltro};
})();
