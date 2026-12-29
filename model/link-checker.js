// ============================================
// model/link-checker.js
// O verificador utiliza a mesma API privada de vendedores via POST.
// ============================================
const LinkCheckerService = {
    verificar(_endpoint, matriculas) {
        return GoogleSheetsService.verificarLinks(matriculas);
    }
};
