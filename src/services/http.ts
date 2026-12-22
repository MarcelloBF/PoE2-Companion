/**
 * Cliente HTTP mínimo usado por todos os serviços.
 *  - Sempre envia o User-Agent do app com o contato configurado (a GGG e o
 *    poe.ninja pedem isso).
 *  - Tem timeout, para o overlay nunca ficar "carregando" para sempre.
 *  - Suporta If-None-Match (ETag) para o cache.
 */

export const APP_NAME = 'PoE2Companion'

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url: string
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

export interface HttpClientOptions {
  appVersion: string
  /** Contato que vai no User-Agent (e-mail ou usuário). Configurável na tela de opções. */
  getContact: () => string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export interface HttpResponse<T> {
  status: number
  headers: Headers
  data?: T
  etag?: string
}

export class HttpClient {
  constructor(private readonly opts: HttpClientOptions) {}

  userAgent(): string {
    const contact = this.opts.getContact().trim() || 'contact not configured'
    return `${APP_NAME}/${this.opts.appVersion} (${contact})`
  }

  /** GET simples que devolve texto (usado para baixar códigos de build do pobb.in). */
  async getText(url: string): Promise<string> {
    const fetchImpl = this.opts.fetchImpl ?? fetch
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': this.userAgent(), Accept: 'text/plain' },
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 15_000)
    })
    if (!res.ok) throw new HttpError(`HTTP ${res.status} em ${url}`, res.status, url)
    return res.text()
  }

  async request<T>(
    url: string,
    init: { method?: 'GET' | 'POST'; body?: unknown; etag?: string } = {}
  ): Promise<HttpResponse<T>> {
    const headers: Record<string, string> = { 'User-Agent': this.userAgent(), Accept: 'application/json' }
    if (init.body !== undefined) headers['Content-Type'] = 'application/json'
    if (init.etag) headers['If-None-Match'] = init.etag

    const fetchImpl = this.opts.fetchImpl ?? fetch
    const res = await fetchImpl(url, {
      method: init.method ?? 'GET',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 15_000)
    })

    if (res.status === 304) return { status: 304, headers: res.headers }
    if (!res.ok) {
      // A API de trade devolve {"error":{"message": "..."}} nos erros.
      let detail = ''
      try {
        const body = (await res.json()) as { error?: { message?: string } }
        detail = body.error?.message ?? ''
      } catch {
        /* corpo não é JSON */
      }
      throw new HttpError(`HTTP ${res.status} em ${url}${detail ? `: ${detail}` : ''}`, res.status, url)
    }
    return {
      status: res.status,
      headers: res.headers,
      data: (await res.json()) as T,
      etag: res.headers.get('etag') ?? undefined
    }
  }
}
