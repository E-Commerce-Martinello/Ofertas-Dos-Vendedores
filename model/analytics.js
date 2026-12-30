// Martinello 1.6.3.2 — eventos no Google Sheets (sem gravar no Firebase).
// Registro público, indicativo: não comprova o envio pelo WhatsApp.
const AnalyticsService = {
    _diagnostico(status, detalhe = '') {
        if (CONFIG.environment !== 'TESTE') return;
        try {
            localStorage.setItem(`martTelemetriaDiagnostico_${CONFIG.environment}`, JSON.stringify({
                status, detalhe: String(detalhe).slice(0, 200), quando: new Date().toISOString()
            }));
        } catch (_) {}
    },

    // Visita sem matrícula, telefone, IP ou nome. Uma sessão a cada 30 min neste navegador.
    async registrarVisita() {
        const url=ColetorPublico.endpointEventos();
        if(!url) return false;
        let anterior=null;
        try { anterior=JSON.parse(sessionStorage.getItem(`martVisitaPortal_${CONFIG.environment}`)||'null'); } catch(_) {}
        if(anterior?.id && Date.now()-anterior.ts < 1800000) return true;
        const id=`vis_${Date.now()}_${Math.random().toString(36).slice(2,13)}`;
        const query=new URLSearchParams(location.search);
        const fonte=query.get('utm_source')==='whatsapp' && query.get('utm_medium')==='grupo'
          ? 'whatsapp_grupo' : query.has('utm_source') ? 'outro' : 'direto';
        const dados=new URLSearchParams({action:'registrarVisita',origem:location.origin,
          sessionId:id,origemCampanha:fonte,campanha:CampanhasPortal.geral||''});
        try {
            await fetch(url,{method:'POST',mode:'no-cors',keepalive:true,cache:'no-store',
              headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:dados.toString()});
            // Retorno opaco confirma somente despacho; a gravação deve ser conferida no Sheets.
            try {sessionStorage.setItem(`martVisitaPortal_${CONFIG.environment}`,JSON.stringify({id,ts:Date.now()}));} catch(_){}
            return true;
        } catch(e) {console.warn('Medição de visita indisponível:',e);return false;}
    },

    async registrarInicio(oferta, matricula) {
        const ofertaId = String(oferta?.id ?? '').trim();
        const rubi = String(matricula || '').replace(/\D/g, '');
        if (!/^[a-zA-Z0-9_-]{1,40}$/.test(ofertaId) || !/^\d{3,5}$/.test(rubi)) {
            this._diagnostico('erro', 'Matrícula ou identificador de oferta inválido.');
            return false;
        }
        const url = ColetorPublico.endpointEventos();
        if (!url) {
            this._diagnostico('não configurado', 'Configure adminProxyUrl em shared/config.js.');
            console.warn('Registro do portal não configurado em shared/config.js.');
            return false;
        }

        const parametros = new URLSearchParams({
            action: 'registrar',
            ofertaId,
            tituloOferta: String(oferta?.tituloPagina || 'Oferta').slice(0, 100),
            campanha:CampanhasPortal.efetiva(oferta),
            matricula: rubi,
            origem: window.location.origin,
            requestId: `ev_${Date.now()}_${Math.random().toString(36).slice(2,12)}`
        });
        try {
            // A resposta traz só o aviso do antispam (bloqueadoAte); nunca é preciso esperá-la para compartilhar.
            const resposta = await fetch(url, {
                method: 'POST', mode: 'cors', credentials: 'omit',
                headers: {'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'},
                body: parametros.toString(), keepalive: true, cache: 'no-store'
            });
            this._diagnostico('enviado', 'Solicitação enviada ao servidor.');
            let bloqueadoAte = 0;
            try { bloqueadoAte = Number((await resposta.json())?.bloqueadoAte || 0); } catch (_) {}
            return bloqueadoAte > Date.now() ? { bloqueadoAte } : true;
        } catch (erro) {
            this._diagnostico('erro', erro?.message || 'Falha na comunicação com o servidor.');
            console.warn('Registro indicativo não enviado:', erro);
            return false;
        }
    }
};
