// v1.6.15 — Backups privados e auditoria administrativa.
// Somente a conta principal pode acessar esta seção. Sem persistência local
// de dados pessoais, sem alterações nas regras do Firebase e sem auto-restauração.
const SegurancaPresenter = {
    _esc(valor) { return String(valor??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); },
    _permitido() {
        if (!AdminPresenter?._autorizado || AdminPresenter?.ehPrincipal !== true) {
            UI.erro('Somente a conta principal pode criar backups e consultar a auditoria.');
            return false;
        }
        return true;
    },
    _status(texto,erro=false) {
        const el=document.getElementById('segurancaStatus');
        if(el){el.textContent=texto;el.className='vendor-status '+(erro?'error':'ok');}
    },
    exibir() {
        const a=document.getElementById('segurancaFerramentas');
        const b=document.getElementById('segurancaAviso');
        const principal=AdminPresenter?.ehPrincipal===true;
        if(a)a.hidden=!principal;
        if(b)b.hidden=principal;
    },
    async criarBackupPlanilha() {
        if(!this._permitido())return;
        if(!await UI.confirmar('Criar agora uma cópia COMPLETA da planilha no Drive PRIVADO da conta principal? Isso usará espaço no Drive.'))return;
        const btn=document.getElementById('btnBackupPlanilha');
        if(btn)btn.disabled=true;
        this._status('Criando cópia privada da planilha no Google Drive…');
        try {
            const r=await GoogleSheetsService.criarBackupPlanilha();
            if(!r.nome || !r.url || !/^https:\/\/(?:drive\.google\.com\/|docs\.google\.com\/spreadsheets\/d\/)/.test(r.url))throw new Error('A API não confirmou o arquivo do backup.');
            const link=document.getElementById('segurancaBackupLink');
            if(link){link.href=r.url;link.textContent='ABRIR BACKUP: '+r.nome;link.hidden=false;}
            this._status('Backup criado no Drive do proprietário. Verifique as permissões do arquivo e mantenha-o privado.');
            await this.carregarAuditoria();
        } catch(e){this._status('Falha no backup: '+(e.message||e),true);}
        finally{if(btn)btn.disabled=false;}
    },
    async exportarFirebase() {
        if(!this._permitido())return;
        if(!await UI.confirmar('Baixar um arquivo JSON das OFERTAS e da APARÊNCIA do Firebase oficial para este dispositivo? Armazene o arquivo em local privado.'))return;
        const btn=document.getElementById('btnBackupFirebase');
        if(btn)btn.disabled=true;
        this._status('Lendo ofertas e aparência diretamente do Firebase…');
        try {
            const [ofertas,aparencia]=await Promise.all([
                ofertasRef.once('value'),
                AparenciaPortal.referencia.once('value')
            ]);
            const documento={
                formato:'martinello-backup-firebase',versao:1,ambiente:CONFIG.environment,
                criadoEm:new Date().toISOString(),
                nota:'Backup manual. Não contém dados do Sheets nem permissões administrativas. Não restaurar automaticamente.',
                dados:{['ofertasMartinello'+sufixoAmbiente]:ofertas.val(),['aparenciaPortal'+sufixoAmbiente]:aparencia.val()}
            };
            const blob=new Blob([JSON.stringify(documento)],{type:'application/json;charset=utf-8'});
            const url=URL.createObjectURL(blob);
            const a=document.createElement('a');
            a.href=url;
            a.download=`Martinello_Firebase_${CONFIG.environment}_`+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
            a.style.display='none';document.body.appendChild(a);a.click();a.remove();
            setTimeout(()=>URL.revokeObjectURL(url),30000);
            this._status('Arquivo preparado para download. Confira se ele realmente foi salvo no dispositivo.');
        }catch(e){this._status('Falha ao exportar: '+(e.message||e),true);}
        finally{if(btn)btn.disabled=false;}
    },
    _baixar(blob,nome) {
        const url=URL.createObjectURL(blob),a=document.createElement('a');
        a.href=url;a.download=nome;a.style.display='none';document.body.appendChild(a);a.click();a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
    },
    async _lerBase() {
        const r=await GoogleSheetsService._post('consultarBackup');
        if(!r.resultado?.base)throw new Error('A API não devolveu o backup.');
        return r.resultado;
    },
    async baixarBackup() {
        if(!this._permitido())return;
        if(!await UI.confirmar('Baixar o backup COMPLETO? O arquivo contém nomes e telefones: guarde em local privado.'))return;
        const btn=document.getElementById('btnBackupCompleto');
        if(btn)btn.disabled=true;
        this._status('Preparando o backup completo…');
        try {
            const dados=await this._lerBase();
            this._baixar(new Blob([JSON.stringify({formato:'martinello-backup-completo',versao:1,criadoEm:new Date().toISOString(),dados})],
                {type:'application/json;charset=utf-8'}),'Martinello_Backup_'+new Date().toISOString().slice(0,10)+'.json');
            this._status('Backup preparado para download. Confira se o arquivo foi salvo.');
        }catch(e){this._status('Falha no backup: '+(e.message||e),true);}
        finally{if(btn)btn.disabled=false;}
    },
    // Uma aba por assunto, montada a partir do mesmo conteúdo do backup.
    _abas({base={},cadastroAdmin={}}) {
        const core=JSON.parse(cadastroAdmin.json||'{}'),linhas=v=>JSON.parse(v||'[]'),valores=o=>Object.values(o||{});
        const quando=ms=>ms?new Date(ms).toLocaleString('pt-BR'):'';
        const eventos=valores(base.eventos).flatMap(valores).sort((a,b)=>a.iniciadoEm-b.iniciadoEm);
        return {
            'Vendedores':core.linhas||[],
            'Telefones':[['matricula','pessoal','status_pessoal','pessoal_no_grupo','profissional','status_profissional'],...(core.extras||[]).map(r=>r.slice(0,6))],
            'Gerentes':[['matricula','nome','filial','situacao','atualizado_em','telefone'],...linhas(base.config?.gerentes)],
            'Visitas e envios':[['data','tipo','matricula','oferta','titulo','campanha','origem'],...eventos.map(e=>
                [quando(e.iniciadoEm),e.tipo,e.matricula||'',e.ofertaId||'',e.tituloOferta||'',e.campanha||'',e.origem||''])],
            'Contatos':[['matricula','telefone','oferta','situacao','confirmado_em','operador'],...valores(base.contatos).map(c=>
                [c.matricula,c.telefone,c.ofertaId,c.status,c.confirmadoEm,c.ator])],
            'Solicitacoes gerentes':[['id','criado_em','gerente','origem','filial','matricula','nome','telefone','tipo','temporario','situacao','observacao','atualizado_em','processado_por'],
                ...valores(base.solicitacoes).map(linhas)],
            'Grupo WhatsApp':[['telefone','nome'],...linhas(base.grupo).map(r=>r.slice(0,2))],
            'Auditoria':[['data','ator','origem','acao','alvo','resumo'],...valores(base.auditoria).map(a=>[a.data,a.ator,a.origem,a.acao,a.alvo,a.resumo])]
        };
    },
    async exportarExcel() {
        if(!this._permitido())return;
        const btn=document.getElementById('btnExportarExcel');
        if(btn)btn.disabled=true;
        this._status('Montando a planilha Excel…');
        try {
            const [dados]=await Promise.all([this._lerBase(),PlanilhaLoader.garantir()]);
            const livro=XLSX.utils.book_new();
            for(const [nome,linhas] of Object.entries(this._abas(dados)))
                XLSX.utils.book_append_sheet(livro,XLSX.utils.aoa_to_sheet(linhas),nome);
            XLSX.writeFile(livro,'Martinello_'+new Date().toISOString().slice(0,10)+'.xlsx');
            this._status('Planilha Excel preparada para download.');
        }catch(e){this._status('Falha ao exportar: '+(e.message||e),true);}
        finally{if(btn)btn.disabled=false;}
    },
    async carregarAuditoria() {
        if(!this._permitido())return;
        const btn=document.getElementById('btnAtualizarAuditoria');
        if(btn)btn.disabled=true;
        const tbody=document.getElementById('segurancaAuditoriaLinhas');
        if(tbody)tbody.innerHTML='<tr><td colspan="6">Buscando histórico…</td></tr>';
        try {
            const r=await GoogleSheetsService.listarAuditoria();
            const rows=Array.isArray(r.eventos)?r.eventos:[];
            if(tbody)tbody.innerHTML=rows.map(ev=>`<tr>
                <td>${this._esc(ev.data)}</td><td>${this._esc(ev.ator)}</td>
                <td>${this._esc(ev.acao)}</td><td>${this._esc(ev.alvo)}</td>
                <td>${this._esc(ev.resumo)}</td><td>${this._esc(ev.origem==='cliente_declarado'?'Declarado pelo navegador':'Confirmado na API')}</td></tr>`).join('')||'<tr><td colspan="6">Nenhuma alteração registrada desde a ativação da auditoria.</td></tr>';
            const info=document.getElementById('segurancaAuditoriaTotal');
            if(info)info.textContent=`Exibindo ${rows.length} de ${Number(r.total||0)} registros mais recentes.`;
        }catch(e){
            if(tbody)tbody.innerHTML='<tr><td colspan="6">Não foi possível consultar o histórico.</td></tr>';
            this._status('Auditoria indisponível: '+(e.message||e),true);
        }finally{if(btn)btn.disabled=false;}
    },
    async registrarFirebase(tipo,alvo,campos=[]) {
        // Evento declarativo: não constitui trilha imutável de transações no Firebase.
        try {await GoogleSheetsService.registrarAuditoriaFirebase(tipo,String(alvo||'').slice(0,100),campos);}
        catch(e){
            console.warn('Auditoria informativa do Firebase indisponível:',e.message);
            this._status('Alteração salva, mas a auditoria informativa não foi registrada.',true);
        }
    }
};
