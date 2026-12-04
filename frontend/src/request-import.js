const supportedMethods = ['get', 'post']
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

export function parseObject(text, label) {
  let parsed
  try {
    parsed = JSON.parse(text || '{}')
  } catch {
    throw new Error(`${label}须使用有效的 JSON`)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${label}须为 JSON 对象`)
  return parsed
}

export function toParameterRows(object) {
  return Object.entries(object).map(([key, value]) => ({ key, value, original: true }))
}

export function fromParameterRows(rows, label, ignoreCase = false) {
  const seen = new Set()
  const entries = []
  for (const row of rows) {
    const key = row.original ? row.key : row.key.trim()
    if (!key && row.value === '') continue
    if (!key) throw new Error(`请填写${label}名称`)
    const normalized = ignoreCase ? key.toLowerCase() : key
    if (seen.has(normalized)) throw new Error(`${label}名称重复：${key}`)
    seen.add(normalized)
    entries.push([key, row.value])
  }
  return Object.fromEntries(entries)
}

function request(method, rawUrl, headers = {}, body = {}, authType = 'none', auth = {}, warnings = []) {
  method = method.toUpperCase()
  if (!supportedMethods.includes(method.toLowerCase())) throw new Error('当前任务支持 GET 和 POST')
  let url
  try {
    url = new URL(rawUrl)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) throw new Error()
  } catch {
    throw new Error('请提供完整的 HTTP 或 HTTPS 接口地址，地址中不要包含账号、密码或片段')
  }
  const parameters = [...url.searchParams]
  const counts = new Map()
  for (const [name] of parameters) counts.set(name, (counts.get(name) || 0) + 1)
  const repeated = parameters.filter(([name]) => counts.get(name) > 1)
  const query = Object.fromEntries(parameters.filter(([name]) => counts.get(name) === 1))
  url.search = new URLSearchParams(repeated).toString()
  if (repeated.length) warnings.push('同名查询参数已保留在接口地址里')
  return { label: `${method} ${url.host}${url.pathname}`, method, url: url.href, headers, query, body, authType, auth, warnings }
}

function curlArguments(source) {
  const input = source.replace(/\\\r?\n[ \t]*/g, ' ')
  const args = []
  let token = ''
  let quote = ''
  let active = false
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch === quote) {
      quote = ''
    } else if (ch === '\\' && quote !== "'" && i + 1 < input.length) {
      const next = input[i + 1]
      if (!quote || ['"', '\\', '$', '`'].includes(next)) token += input[++i]
      else token += ch
    } else if (quote) {
      token += ch
    } else if (ch === "'" || ch === '"') {
      quote = ch
      active = true
    } else if (/\s/.test(ch)) {
      if (active) args.push(token)
      token = ''
      active = false
    } else {
      if (';&|<>`'.includes(ch)) throw new Error('请粘贴一条独立的 cURL 请求')
      active = true
      token += ch
    }
  }
  if (quote) throw new Error('cURL 的引号未闭合')
  if (active) args.push(token)
  return args
}

function fromCurl(source) {
  const args = curlArguments(source)
  const headers = new Map()
  let method = '', url = '', data, authType = 'none', auth = {}
  const ignored = new Set(['-s', '-S', '-sS', '-L', '-i', '-v', '--silent', '--show-error', '--location', '--include', '--verbose', '--compressed'])
  for (let i = 1; i < args.length; i++) {
    const arg = args[i]
    if (ignored.has(arg)) continue
    if (/^https?:\/\//i.test(arg) && !url) {
      url = arg
      continue
    }
    const equal = arg.startsWith('--') ? arg.indexOf('=') : -1
    const option = equal === -1 ? arg : arg.slice(0, equal)
    if (!['-X', '--request', '--url', '-H', '--header', '-d', '--data', '--data-raw', '--data-binary', '--json', '-u', '--user'].includes(option)) {
      throw new Error(`暂不支持 cURL 选项 ${option}，可粘贴请求行并手动补齐`)
    }
    const value = equal === -1 ? args[++i] : arg.slice(equal + 1)
    if (value === undefined) throw new Error(`cURL 选项 ${option} 缺少值`)
    if (option === '-X' || option === '--request') method = value
    else if (option === '--url') url = value
    else if (option === '-H' || option === '--header') {
      const colon = value.indexOf(':')
      if (colon <= 0 || value.startsWith('@')) throw new Error('请求头须为「名称: 值」')
      headers.set(value.slice(0, colon).trim(), value.slice(colon + 1).trim())
    } else if (option === '-u' || option === '--user') {
      const colon = value.indexOf(':')
      authType = 'basic'
      auth = { username: colon < 0 ? value : value.slice(0, colon), password: colon < 0 ? '' : value.slice(colon + 1) }
    } else {
      if (data !== undefined || value.startsWith('@')) throw new Error('请提供单个内联 JSON 请求体')
      data = value
    }
  }
  const warnings = []
  if (authType === 'basic' && !auth.password) warnings.push('请补填 Basic 密码')
  return request(method || (data === undefined ? 'GET' : 'POST'), url, Object.fromEntries(headers),
    data === undefined ? {} : parseObject(data, '请求体'), authType, auth, warnings)
}

function dereference(document, value) {
  if (!value?.$ref) return value
  if (!value.$ref.startsWith('#/')) return undefined
  try {
    return value.$ref.slice(2).split('/').reduce((current, part) => {
      const key = decodeURIComponent(part).replace(/~1/g, '/').replace(/~0/g, '~')
      return current && own(current, key) ? current[key] : undefined
    }, document)
  } catch {
    return undefined
  }
}

function fromOpenApi(document) {
  const requests = []
  for (const [path, pathItem] of Object.entries(document.paths || {})) {
    if (!pathItem || typeof pathItem !== 'object') continue
    for (const method of supportedMethods) {
      const operation = pathItem[method]
      if (!operation || typeof operation !== 'object') continue
      const server = (operation.servers || pathItem.servers || document.servers)?.[0]
      const base = server?.url?.replace(/\{([^{}]+)\}/g, (match, name) => server.variables?.[name]?.default ?? match)
        || (document.host ? `${document.schemes?.[0] || 'https'}://${document.host}${document.basePath || ''}` : '')
      const params = new Map()
      for (const item of [...(pathItem.parameters || []), ...(operation.parameters || [])]) {
        const parameter = dereference(document, item)
        if (parameter) params.set(`${parameter.in} ${parameter.name}`, parameter)
      }
      const headers = Object.create(null)
      const query = Object.create(null)
      const warnings = []
      let requestPath = path
      for (const parameter of params.values()) {
        const { name, required } = parameter
        const schema = dereference(document, parameter.schema)
        const value = parameter.example ?? parameter.default ?? schema?.example ?? schema?.default
        const scalar = ['string', 'number', 'boolean'].includes(typeof value)
        if (parameter.in === 'path' && scalar) requestPath = requestPath.replaceAll(`{${name}}`, encodeURIComponent(String(value)))
        if (parameter.in === 'query' && (scalar || required)) query[name] = scalar ? value : ''
        if (parameter.in === 'header' && (scalar || required)) headers[name] = scalar ? value : ''
        if (required && !scalar && ['path', 'query', 'header'].includes(parameter.in)) warnings.push(`请填写 ${name}`)
      }
      if (/\{[^{}]+\}/.test(requestPath)) warnings.push('请在接口地址中替换路径参数')
      const json = dereference(document, operation.requestBody)?.content?.['application/json']
      const bodySchema = dereference(document, json?.schema)
      const bodyParam = [...params.values()].find(parameter => parameter.in === 'body')
      const bodyExample = json?.example ?? Object.values(json?.examples || {}).map(example => dereference(document, example)?.value).find(value => value !== undefined)
        ?? bodySchema?.example ?? dereference(document, bodyParam?.schema)?.example
      const body = bodyExample && typeof bodyExample === 'object' && !Array.isArray(bodyExample) ? bodyExample : {}
      if ((operation.requestBody || bodyParam) && !Object.keys(body).length) warnings.push('请核对并补充请求体')
      let authType = 'none'
      const security = (operation.security ?? document.security)?.[0] || {}
      const authNames = Object.keys(security)
      for (const name of authNames) {
        const scheme = dereference(document, document.components?.securitySchemes?.[name] || document.securityDefinitions?.[name])
        if (scheme?.scheme === 'bearer') authType = 'token'
        else if (scheme?.scheme === 'basic' || scheme?.type === 'basic') authType = 'basic'
        else if (scheme?.type === 'apiKey' && scheme.in === 'header') headers[scheme.name] ??= ''
        else if (scheme?.type === 'apiKey' && scheme.in === 'query') query[scheme.name] ??= ''
        warnings.push(`请填写认证：${name}`)
      }
      const rawUrl = `${base.replace(/\/$/, '')}${requestPath}`
      let parsed
      if (/^https?:\/\//i.test(rawUrl)) {
        parsed = request(method, rawUrl, headers, body, authType, {}, warnings)
        parsed.url = parsed.url.replace(/%7B/gi, '{').replace(/%7D/gi, '}')
      } else {
        parsed = { method: method.toUpperCase(), url: rawUrl, headers, body, authType, auth: {}, warnings: ['请补齐接口域名', ...warnings] }
      }
      requests.push({ ...parsed, label: `${method.toUpperCase()} ${path}${operation.summary ? ` · ${operation.summary}` : ''}`,
        query: { ...parsed.query, ...query } })
    }
  }
  if (!requests.length) throw new Error('文档里没有可导入的 GET 或 POST 接口')
  return requests
}

function fromRequestLine(source) {
  const lines = source.split(/\r?\n/)
  let requestLine = lines.findIndex(line => /^\s*(GET|POST)\s+https?:\/\/\S+/i.test(line))
  let method
  let url
  if (requestLine >= 0) {
    [, method, url] = lines[requestLine].trim().match(/^(GET|POST)\s+(\S+)/i)
  } else {
    const methodLine = lines.map(line => /(?:请求方式|请求方法|Method)\s*[:：]\s*`?(GET|POST)\b/i.exec(line)).find(Boolean)
    requestLine = lines.findIndex(line => /(?:请求地址|接口地址|URL)\s*[:：]\s*`?https?:\/\//i.test(line))
    if (requestLine < 0) {
      if (/^https?:\/\/\S+$/i.test(source)) return request('GET', source)
      throw new Error('未识别到接口，请粘贴 OpenAPI JSON、cURL 或「GET/POST + 完整 URL」')
    }
    method = methodLine?.[1] || 'GET'
    url = /https?:\/\/[^\s`]+/i.exec(lines[requestLine])[0]
  }
  const headers = Object.create(null)
  let body = {}
  for (let i = requestLine + 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (line.startsWith('{')) {
      body = parseObject(lines.slice(i).join('\n'), '请求体')
      break
    }
    const match = /^([\w-]+):\s*(.*)$/.exec(line)
    if (match) headers[match[1]] = match[2]
    else if (line) break
  }
  return request(method, url, headers, body)
}

export function parseRequestDocument(input) {
  const requests = readDocument(input)
  for (const draft of requests) {
    let masked = false
    const clearMasks = value => {
      if (value === '******') {
        masked = true
        return ''
      }
      if (Array.isArray(value)) return value.map(clearMasks)
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clearMasks(v)]))
      return value
    }
    for (const key of ['headers', 'query', 'body', 'auth']) draft[key] = clearMasks(draft[key])
    if (masked) draft.warnings.push('已清空示例中的掩码值，请填写真实凭据')
  }
  return requests
}

function readDocument(input) {
  const source = input.trim()
  if (!source) throw new Error('请先粘贴接口文档或请求示例')
  if (source.length > 1_000_000) throw new Error('文档过大，请粘贴需要的接口片段')
  if (source.startsWith('{')) {
    const document = parseObject(source, '接口文档')
    if (document.openapi || document.swagger) return fromOpenApi(document)
    if (typeof document.url === 'string') {
      return [request(document.method || 'GET', document.url, document.headers || {}, document.body || {})]
    }
    throw new Error('JSON 文档需为 OpenAPI、Swagger 或包含 url 的请求示例')
  }
  const fenced = [...source.matchAll(/^```[^\r\n]*\r?\n([\s\S]*?)^```[ \t]*$/gm)]
  const blocks = fenced.map(match => match[1].trim())
  const curl = blocks.find(text => /^curl(?:\.exe)?\s/i.test(text))
  if (curl) return [fromCurl(curl)]
  for (const text of blocks) {
    if (!text.startsWith('{')) continue
    try {
      const json = JSON.parse(text)
      if (json?.openapi || json?.swagger || typeof json?.url === 'string') return readDocument(text)
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
  }
  const rawRequest = blocks.find(text => /^(GET|POST)\s+https?:\/\//i.test(text))
  if (rawRequest) return [fromRequestLine(rawRequest)]
  if (/^curl(?:\.exe)?\s/i.test(source)) return [fromCurl(source)]
  return [fromRequestLine(source)]
}
