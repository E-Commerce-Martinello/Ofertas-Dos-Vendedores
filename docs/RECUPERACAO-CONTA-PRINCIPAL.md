# Recuperação da conta principal

A conta principal é a do e-mail `loan.martinello@gmail.com`. Ela está escrita em dois lugares:
- `infrastructure/cloudflare/worker.mjs` (constante `DONO`);
- `infrastructure/firebase/database.rules.OFICIAL.json` (regras de gravação).

Só ela adiciona ou remove administradores e baixa o backup completo. Administradores comuns não fazem isso.

## Se a conta for perdida ou bloqueada
1. Primeiro tente recuperar a conta pelo Google (recuperação de conta, verificação em duas etapas, e-mail de apoio).
2. Se não for possível, é preciso trocar o e-mail dono nos dois lugares acima, com acesso ao GitHub, ao Cloudflare e ao Firebase:
   - no Worker, mude `DONO` e publique o Worker de novo;
   - nas regras, troque o e-mail e publique as regras no Console do Firebase;
   - entre no painel com a nova conta.
3. Com a nova conta, abra **Acessos** e confira a lista de administradores.

## Prevenção
- Ative a verificação em duas etapas e guarde os códigos de backup do Google.
- Guarde o acesso ao GitHub, Cloudflare e Firebase em pelo menos uma segunda pessoa de confiança.
- Baixe o backup completo (Configurações) com regularidade e guarde fora do computador da empresa.
