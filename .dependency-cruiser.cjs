// Regras de dependência do Balcão (G4, G6, G7, G8, G9 e a própria G12).
// tsPreCompilationDeps: true faz os imports SÓ DE TIPO (import type, export type, import('x').T)
// contarem como dependência — sem isso a G6 e a G8 deixariam passar `import type { Request } from 'express'`.
// O nome de cada regra é o ID do gate: scripts/gates.mjs usa rule.name direto na lista final.

// Pacote npm, resolvido (…/node_modules/<pkg>/…) ou não resolvido (<pkg>).
const pkg = (...names) => `(^|/)node_modules/(${names.join('|')})(/|$)|^(${names.join('|')})(/|$)`

const PRISMA = pkg('@prisma/client', '\\.prisma/client', '@prisma/[a-z-]+')
const EXPRESS = pkg('express', '@types/express', 'express-serve-static-core', '@types/express-serve-static-core', 'multer', '@types/multer')
const OPENAI = pkg('openai')

module.exports = {
  forbidden: [
    {
      name: 'G4',
      severity: 'error',
      comment: 'api/src/http/ não fala com o banco: nada de @prisma/client nem de api/src/repositories/. Rotas chamam serviços.',
      from: { path: '^api/src/http/' },
      to: { path: [PRISMA, '^api/src/repositories/'] },
    },
    {
      name: 'G6',
      severity: 'error',
      comment: 'api/src/services/ não conhece HTTP: nada de express, multer ou api/src/http/ (nem import de tipo).',
      from: { path: '^api/src/services/' },
      to: { path: [EXPRESS, '^api/src/http/'] },
    },
    {
      name: 'G7',
      severity: 'error',
      comment: 'O pacote openai só é importado em api/src/integrations/.',
      from: { pathNot: '^api/src/integrations/' },
      to: { path: OPENAI },
    },
    {
      name: 'G8',
      severity: 'error',
      comment: 'web/ não importa nada de api/ (nem tipos). Tipos do front ficam em web/src/.',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9',
      severity: 'error',
      comment: 'Nenhum import circular em api/src/ nem em web/src/.',
      from: { path: '^(api|web)/src/' },
      to: { circular: true },
    },
    {
      name: 'G12',
      severity: 'error',
      comment:
        'Regra própria: @prisma/client só em api/src/repositories/. O worker criava o próprio PrismaClient com a URL lida do ambiente; ' +
        'todo acesso ao banco passa pelos repositórios (um único client, configurado em api/src/config/).',
      from: { path: '^api/src/', pathNot: '^api/src/repositories/' },
      to: { path: PRISMA },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Atenção: NÃO excluir node_modules aqui — exclude remove também as dependências PARA pacotes npm,
    // e as regras G4/G6/G7/G12 deixam de ver express, openai e @prisma/client sem nenhum aviso.
    exclude: { path: '(^|/)dist/' },
    tsPreCompilationDeps: true,
    detectJSDocImports: true,
    moduleSystems: ['es6', 'cjs', 'tsd', 'amd'],
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
      extensions: ['.ts', '.tsx', '.d.ts', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json'],
    },
    skipAnalysisNotInRules: false,
  },
}
