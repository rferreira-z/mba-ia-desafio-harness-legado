// Regras do Balcão que olham o código (AST), e não o grafo de imports.
// Cada regra é mapeada para um ID de gate em scripts/gates.mjs (GATE_OF_ESLINT_RULE).

function propName(node) {
  if (!node) return undefined
  if (node.type === 'Identifier') return node.name
  if (node.type === 'Literal') return String(node.value)
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked
  return undefined
}

function unwrap(node) {
  while (node && (node.type === 'TSAsExpression' || node.type === 'TSNonNullExpression' || node.type === 'TSSatisfiesExpression' || node.type === 'ChainExpression' || node.type === 'TSTypeAssertion')) {
    node = node.expression
  }
  return node
}

// process | globalThis.process | global.process | window.process | globalThis['process']
function isProcess(node) {
  node = unwrap(node)
  if (!node) return false
  if (node.type === 'Identifier') return node.name === 'process'
  if (node.type === 'MemberExpression') {
    const obj = unwrap(node.object)
    return obj?.type === 'Identifier' && ['globalThis', 'global', 'window', 'self'].includes(obj.name) && propName(node.property) === 'process'
  }
  return false
}

function isImportMeta(node) {
  node = unwrap(node)
  return node?.type === 'MetaProperty' && node.meta.name === 'import' && node.property.name === 'meta'
}

function patternHasEnv(pattern) {
  return pattern?.type === 'ObjectPattern' && pattern.properties.some((p) => p.type === 'Property' && propName(p.key) === 'env')
}

const PROCESS_MODULES = new Set(['process', 'node:process'])

// G5: variáveis de ambiente só são lidas em api/src/config/ e web/src/config/.
const envSoNoConfig = {
  meta: {
    type: 'problem',
    docs: { description: 'process.env / import.meta.env só na pasta config/ (G5)' },
    schema: [],
    messages: {
      processEnv: 'G5: process.env fora de api/src/config/. Leia a variável em api/src/config/ e importe o valor de lá.',
      processModule: 'G5: o módulo "process" só é importado em api/src/config/.',
      metaEnv: 'G5: import.meta.env fora de web/src/config/. Leia a variável em web/src/config/ e importe o valor de lá.',
    },
  },
  create(context) {
    return {
      MemberExpression(node) {
        if (propName(node.property) !== 'env') return
        if (isProcess(node.object)) context.report({ node, messageId: 'processEnv' })
        else if (isImportMeta(node.object)) context.report({ node, messageId: 'metaEnv' })
      },
      VariableDeclarator(node) {
        if (!patternHasEnv(node.id)) return
        if (isProcess(node.init)) context.report({ node, messageId: 'processEnv' })
        else if (isImportMeta(node.init)) context.report({ node, messageId: 'metaEnv' })
      },
      AssignmentExpression(node) {
        if (!patternHasEnv(node.left)) return
        if (isProcess(node.right)) context.report({ node, messageId: 'processEnv' })
        else if (isImportMeta(node.right)) context.report({ node, messageId: 'metaEnv' })
      },
      ImportDeclaration(node) {
        if (PROCESS_MODULES.has(node.source.value)) context.report({ node, messageId: 'processModule' })
      },
      ImportExpression(node) {
        if (PROCESS_MODULES.has(propName(node.source))) context.report({ node, messageId: 'processModule' })
      },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require' && PROCESS_MODULES.has(propName(node.arguments[0]))) {
          context.report({ node, messageId: 'processModule' })
        }
      },
      TSImportEqualsDeclaration(node) {
        if (node.moduleReference.type === 'TSExternalModuleReference' && PROCESS_MODULES.has(propName(node.moduleReference.expression))) {
          context.report({ node, messageId: 'processModule' })
        }
      },
    }
  },
}

// G11 (regra própria): nenhum endereço fixo fora de config/. Duas cópias rodando juntas
// só funcionam se host, porta, URL e pasta de cada uma vierem da configuração.
const FIXED_ADDRESS = /\blocalhost\b|\b127\.0\.0\.1\b|\b0\.0\.0\.0\b|\[::1?\]|[a-z][a-z0-9+.-]*:\/\/|(^|[\s'"`(=])\/tmp(\/|$)/i

const semEnderecoFixo = {
  meta: {
    type: 'problem',
    docs: { description: 'Sem host, porta, URL ou pasta fixos fora de config/ (G11)' },
    schema: [],
    messages: {
      fixed: 'G11: endereço fixo "{{text}}". Host, URL, porta e pasta vêm da configuração (api/src/config/ ou web/src/config/).',
    },
  },
  create(context) {
    function check(node, text) {
      if (typeof text !== 'string' || !FIXED_ADDRESS.test(text)) return
      context.report({ node, messageId: 'fixed', data: { text: text.length > 60 ? `${text.slice(0, 57)}...` : text } })
    }
    return {
      Literal(node) {
        if (node.parent?.type === 'ImportDeclaration' || node.parent?.type === 'ExportNamedDeclaration' || node.parent?.type === 'ExportAllDeclaration') return
        if (node.parent?.type === 'ImportExpression' || node.parent?.type === 'TSExternalModuleReference') return
        if (node.parent?.type === 'CallExpression' && node.parent.callee.type === 'Identifier' && node.parent.callee.name === 'require') return
        check(node, node.value)
      },
      TemplateElement(node) {
        check(node, node.value.cooked)
      },
      JSXText(node) {
        check(node, node.value)
      },
    }
  },
}

// G13 (regra própria): no front, só web/src/api/client.ts fala HTTP com a API.
// Chamadas soltas repetiam a URL da API (e a quebravam numa segunda cópia) e pulavam o tratamento de 401.
const HTTP_GLOBALS = new Set(['fetch'])
const HTTP_CONSTRUCTORS = new Set(['XMLHttpRequest', 'WebSocket', 'EventSource'])
const HTTP_MODULES = /^(axios|ky|got|node-fetch|superagent|ofetch)(\/|$)/

const httpSoNoCliente = {
  meta: {
    type: 'problem',
    docs: { description: 'Chamadas HTTP do front só em web/src/api/client.ts (G13)' },
    schema: [],
    messages: {
      http: 'G13: chamada HTTP ({{what}}) fora de web/src/api/client.ts. Use apiFetch (JSON) ou apiRequest (Response crua) de web/src/api/client.ts.',
    },
  },
  create(context) {
    function isGlobalObject(node) {
      node = unwrap(node)
      return node?.type === 'Identifier' && ['window', 'globalThis', 'self'].includes(node.name)
    }
    function report(node, what) {
      context.report({ node, messageId: 'http', data: { what } })
    }
    return {
      Identifier(node) {
        // fetch(...), const f = fetch, { fetch } = window
        if (!HTTP_GLOBALS.has(node.name) && !HTTP_CONSTRUCTORS.has(node.name)) return
        const p = node.parent
        if (p?.type === 'MemberExpression' && p.property === node && !p.computed) {
          if (isGlobalObject(p.object)) report(p, `${p.object.name}.${node.name}`)
          return
        }
        if (p?.type === 'Property' && p.key === node && p.parent?.type === 'ObjectExpression') return
        if (p?.type === 'Property' && p.parent?.type === 'ObjectPattern' && p.key === node) {
          const decl = p.parent.parent
          if (decl?.type === 'VariableDeclarator' && isGlobalObject(decl.init)) report(node, node.name)
          return
        }
        if (p?.type?.startsWith('TS') || p?.type === 'ImportSpecifier' || p?.type === 'ExportSpecifier') return
        // declarações locais com esse nome não contam
        const scope = context.sourceCode.getScope(node)
        let s = scope
        while (s) {
          const v = s.set.get(node.name)
          if (v && v.defs.length > 0) return
          s = s.upper
        }
        report(node, node.name)
      },
      MemberExpression(node) {
        if (node.computed && isGlobalObject(node.object)) {
          const name = propName(node.property)
          if (name && (HTTP_GLOBALS.has(name) || HTTP_CONSTRUCTORS.has(name))) report(node, name)
        }
      },
      ImportDeclaration(node) {
        if (HTTP_MODULES.test(node.source.value)) report(node, node.source.value)
      },
      ImportExpression(node) {
        const name = propName(node.source)
        if (name && HTTP_MODULES.test(name)) report(node, name)
      },
    }
  },
}

export default {
  meta: { name: 'eslint-plugin-balcao' },
  rules: {
    'env-so-no-config': envSoNoConfig,
    'sem-endereco-fixo': semEnderecoFixo,
    'http-so-no-cliente': httpSoNoCliente,
  },
}
