// Login Google com sessão preservada nas atualizações da página e encerrada ao fechar o navegador; autorização continua no Apps Script.
// A autorização é validada NOVAMENTE pelo Apps Script no servidor.
const Auth = {
    async iniciar() {
        if (!firebase.auth) throw new Error('Firebase Authentication não carregou.');
        await this.definirPersistencia(this.lembrar());
        return await new Promise((resolve, reject) => {
            let cancelar = () => {};
            cancelar = firebase.auth().onAuthStateChanged(usuario => {
                cancelar(); resolve(usuario);
            }, erro => { cancelar(); reject(erro); });
        });
    },

    // "Lembrar login": mantém a sessão neste aparelho mesmo depois de fechar o navegador. Desmarcado, ela termina ao fechar.
    _chaveLembrar: 'martAdminLembrarLogin',
    lembrar() { try { return localStorage.getItem(this._chaveLembrar) === '1'; } catch (_) { return false; } },
    async definirPersistencia(lembrar) {
        try { localStorage.setItem(this._chaveLembrar, lembrar ? '1' : '0'); } catch (_) {}
        const P = firebase.auth.Auth.Persistence;
        await firebase.auth().setPersistence(lembrar ? P.LOCAL : P.SESSION);
    },

    usuarioAtual() { return firebase.auth().currentUser; },

    async entrarGoogle() {
        const caixa = document.getElementById('lembrarLogin');
        if (caixa) await this.definirPersistencia(caixa.checked);
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const resultado = await firebase.auth().signInWithPopup(provider);
        if (!resultado.user || !resultado.user.emailVerified) {
            await firebase.auth().signOut();
            throw new Error('É necessária uma conta Google com e-mail verificado.');
        }
        return resultado.user;
    },

    async idToken() {
        const usuario = this.usuarioAtual();
        if (!usuario) throw new Error('Entre com a conta Google autorizada para continuar.');
        // Firebase renova automaticamente o token quando necessário.
        return usuario.getIdToken();
    },

    async sair() { await firebase.auth().signOut(); }
};
