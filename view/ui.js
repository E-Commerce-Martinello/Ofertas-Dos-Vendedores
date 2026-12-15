// ============================================
// view/ui.js — COMPONENTES DE INTERFACE
// ============================================

const UI = {

    // ----- TEMA -----
    tema: {
        aplicar(t) {
            const escuro = t === 'dark';
            // A classe usada pelo CSS inicial tinha !important e permanecia no HTML
            // quando o usuario alterava para claro; isso deixava o fundo preto.
            document.documentElement.classList.toggle('dark-mode-pre', escuro);
            document.body.classList.toggle('dark-mode', escuro);
            Storage.salvarTema(t);
            const ic = document.querySelector('.dark-mode-toggle i');
            if (ic) ic.className = t === 'dark' ? 'fas fa-sun' : 'fas fa-moon';
        },
        toggle() {
            const isDark = document.body.classList.contains('dark-mode');
            this.aplicar(isDark ? 'light' : 'dark');
        },
    },

    // ----- TEXTOS DE DETALHE (botão ao lado do tema) -----
    // Marca os textos explicativos que já estão na página e permite escondê-los; a escolha fica neste navegador.
    detalhes: {
        chave: 'martDetalhesOcultos',
        seletor: '.vendor-subtext,.dashboard-explicacao,.aparencia-ajuda,.import-etapa>small',
        iniciar() {
            document.querySelectorAll(this.seletor).forEach(el => {
                if (!el.id && !el.hasAttribute('role') && !el.hasAttribute('aria-live')) el.classList.add('texto-detalhe');
            });
            let ocultos = false;
            try { ocultos = localStorage.getItem(this.chave) === '1'; } catch (_) {}
            this.aplicar(ocultos);
        },
        aplicar(ocultos) {
            document.body.classList.toggle('sem-detalhes', ocultos);
            const b = document.getElementById('btnDetalhes');
            if (!b) return;
            b.setAttribute('aria-pressed', String(!ocultos));
            b.title = ocultos ? 'Mostrar textos de detalhe' : 'Esconder textos de detalhe';
            const i = b.querySelector('i'); if (i) i.className = ocultos ? 'fas fa-eye-slash' : 'fas fa-eye';
        },
        alternar() {
            const ocultos = !document.body.classList.contains('sem-detalhes');
            try { localStorage.setItem(this.chave, ocultos ? '1' : '0'); } catch (_) {}
            this.aplicar(ocultos);
        },
    },

    // ----- NOTIFICAÇÕES -----
    notificar(msg, tipo = 'sucesso', ms = 3000) {
        const div = document.createElement('div');
        div.className = `notificacao notificacao-${tipo}`;
        const icone=document.createElement('span'),texto=document.createElement('span');
        icone.className='notif-icone';icone.textContent=tipo==='sucesso'?'✅':'❌';texto.textContent=String(msg);
        div.setAttribute('role',tipo==='sucesso'?'status':'alert');div.append(icone,texto);
        document.body.appendChild(div);
        setTimeout(() => {
            div.classList.add('notificacao-saindo');
            setTimeout(() => div.remove(), 300);
        }, ms);
    },
    ok(msg)   { this.notificar(msg, 'sucesso'); },
    erro(msg) { this.notificar(msg, 'erro'); },

    // ----- CONFIRMAÇÃO (substitui o confirm() do navegador) -----
    // Uso: if (!await UI.confirmar('Texto', {titulo:'Excluir', confirmar:'EXCLUIR', perigo:true})) return;
    confirmar(mensagem, opcoes = {}) {
        const o = Object.assign({ titulo: 'Confirmar', confirmar: 'CONFIRMAR', cancelar: 'CANCELAR', perigo: false }, opcoes);
        return new Promise(resolve => {
            const anterior = document.activeElement;
            const fundo = document.createElement('div');
            fundo.className = 'ui-confirmar-fundo';
            const caixa = document.createElement('div');
            caixa.className = 'ui-confirmar';
            caixa.setAttribute('role', 'alertdialog'); caixa.setAttribute('aria-modal', 'true');
            const titulo = document.createElement('h2'); titulo.id = 'uiConfirmarTitulo'; titulo.textContent = o.titulo;
            const texto = document.createElement('p'); texto.id = 'uiConfirmarTexto'; texto.textContent = String(mensagem);
            caixa.setAttribute('aria-labelledby', titulo.id); caixa.setAttribute('aria-describedby', texto.id);
            const acoes = document.createElement('div'); acoes.className = 'ui-confirmar-acoes';
            const nao = document.createElement('button'); nao.type = 'button'; nao.className = 'btn-outline'; nao.textContent = o.cancelar;
            const sim = document.createElement('button'); sim.type = 'button';
            sim.className = o.perigo ? 'btn-danger' : 'btn-primary'; sim.textContent = o.confirmar;
            acoes.append(nao, sim); caixa.append(titulo, texto, acoes); fundo.append(caixa);
            const fechar = valor => {
                document.removeEventListener('keydown', tecla, true); fundo.remove();
                if (anterior && anterior.focus) try { anterior.focus(); } catch (_) {}
                resolve(valor);
            };
            const tecla = ev => {
                if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fechar(false); }
                else if (ev.key === 'Tab') { // mantém o foco dentro da janela
                    ev.preventDefault(); (document.activeElement === sim ? nao : sim).focus();
                }
            };
            nao.onclick = () => fechar(false); sim.onclick = () => fechar(true);
            fundo.addEventListener('mousedown', ev => { if (ev.target === fundo) fechar(false); });
            document.addEventListener('keydown', tecla, true);
            document.body.appendChild(fundo);
            (o.perigo ? nao : sim).focus();
        });
    },

    // ----- IMAGEM -----

    // Comprime e redimensiona imagem antes de converter para base64
    // Resolve o problema de imagens grandes serem rejeitadas pelo Firebase
    async paraBase64(file, maxPx = 1000, qualidade = 0.80) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(file);

            img.onload = () => {
                URL.revokeObjectURL(url);

                // Calcular novas dimensões mantendo proporção
                let { width, height } = img;
                if (width > maxPx || height > maxPx) {
                    if (width > height) {
                        height = Math.round(height * maxPx / width);
                        width  = maxPx;
                    } else {
                        width  = Math.round(width * maxPx / height);
                        height = maxPx;
                    }
                }

                // Desenhar no canvas com novo tamanho
                const canvas = document.createElement('canvas');
                canvas.width  = width;
                canvas.height = height;
                canvas.getContext('2d').drawImage(img, 0, 0, width, height);

                const base64 = canvas.toDataURL('image/jpeg', qualidade);
                const kbOriginal = Math.round(file.size / 1024);
                const kbFinal    = Math.round(base64.length * 0.75 / 1024);
                console.log(`🖼️ Imagem: ${kbOriginal}KB original → ${kbFinal}KB comprimida (${width}×${height}px)`);

                resolve(base64);
            };

            img.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('Falha ao carregar imagem'));
            };

            img.src = url;
        });
    },

    imagemFallback(imgEl, fallback) {
        imgEl.onerror = () => { imgEl.src = fallback; imgEl.onerror = null; };
        if (imgEl.complete && imgEl.naturalHeight === 0) imgEl.src = fallback;
    },
};

// Alias global
const TEMA = UI.tema;
