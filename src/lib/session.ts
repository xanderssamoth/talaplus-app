import i18n from '@/i18n';
import * as SecureStore from 'expo-secure-store';

export const API_BASE_URL = 'https://admin.talaplus.tv/api';

type ApiResponse<T> = {
  success?: boolean;
  message?: unknown;
  data?: T;
  errors?: Record<string, string[]>;
  lastPage?: number | null;
  count?: number | null;
};

type UserPayload = {
  id?: string | number;
  firstname?: string | null;
  lastname?: string | null;
  surname?: string | null;
  email?: string | null;
  phone?: string | null;
  username?: string | null;
  password?: string | null;
  avatar_url?: string | null;
  avatar?: string | null;
  api_token?: string | null;
  token?: string | null;
  access_token?: string | null;
  plain_text_token?: string | null;
  plainTextToken?: string | null;
  user?: UserPayload | null;
};

type SignUpResponseData = {
  user?: UserPayload;
  password_reset?: unknown;
};

export type AppUser = {
  id: string;
  firstname: string;
  lastname: string;
  email: string;
  phone: string;
  username: string;
  password?: string;
  avatar_url: string;
  token?: string;
  isVisitor?: boolean;
};

export class ApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = 'ApiError';
  }
}

let currentUser: AppUser | null = null;
const SESSION_KEY = 'talaplus.session.v1';

async function persistSession(user: AppUser | null) {
  try {
    if (user) {
      const { password: _password, ...safeUser } = user;
      await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(safeUser));
    }
    else await SecureStore.deleteItemAsync(SESSION_KEY);
  } catch {
    // The in-memory session still works on unsupported platforms.
  }
}

export async function restoreSession() {
  if (currentUser) return currentUser;
  try {
    const stored = await SecureStore.getItemAsync(SESSION_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as AppUser;
    if (!parsed?.id || !parsed?.username) return null;
    if (!parsed.token && !parsed.isVisitor) {
      await persistSession(null);
      return null;
    }
    currentUser = parsed;
    return currentUser;
  } catch {
    return null;
  }
}

const fallbackUser: AppUser = {
  id: 'guest',
  firstname: 'TALA+',
  lastname: 'User',
  email: '',
  phone: '',
  username: 'talaplus',
  avatar_url: '',
};

function formatMessage(message: unknown): string | null {
  if (!message) {
    return null;
  }

  if (typeof message === 'string') {
    return message;
  }

  if (Array.isArray(message)) {
    return message.map(formatMessage).filter(Boolean).join('\n') || null;
  }

  if (typeof message === 'object') {
    return Object.values(message)
      .map(formatMessage)
      .filter(Boolean)
      .join('\n') || null;
  }

  return String(message);
}

function formatErrors(errors?: Record<string, string[]>): string | null {
  if (!errors) {
    return null;
  }

  return Object.values(errors).flat().join('\n') || null;
}

function getErrorMessage(body: ApiResponse<unknown> | null, fallback: string) {
  return formatErrors(body?.errors) ?? formatMessage(body?.message) ?? fallback;
}

function serializeError(error: unknown) {
  if (!error || typeof error !== 'object') return String(error);
  const value = error as Error & { code?: unknown; cause?: unknown };
  return {
    name: value.name,
    message: value.message,
    code: value.code,
    cause: value.cause instanceof Error ? value.cause.message : value.cause,
    stack: value.stack,
  };
}

function extractToken(...sources: unknown[]): string | undefined {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    const data = source as Record<string, unknown>;
    for (const key of ['api_token', 'token', 'access_token', 'plain_text_token', 'plainTextToken']) {
      const value = data[key];
      if (typeof value === 'string' && value.trim()) return value.trim().replace(/^Bearer\s+/i, '');
    }
  }
  return undefined;
}

function normalizeUser(payload: unknown, token?: string): AppUser {
  const raw = (Array.isArray(payload) ? payload[0] : payload) as UserPayload | undefined;
  const user = raw?.user && typeof raw.user === 'object' ? raw.user : raw;

  if (!user || typeof user !== 'object') {
    throw new ApiError('La r\u00e9ponse du serveur ne contient pas les donn\u00e9es utilisateur.');
  }

  const firstname = user.firstname ?? '';
  const lastname = user.lastname ?? user.surname ?? '';
  const username = user.username ?? user.email ?? user.phone ?? '';

  return {
    id: String(user.id ?? username ?? Date.now()),
    firstname,
    lastname,
    email: user.email ?? '',
    phone: user.phone ?? '',
    username,
    password: user.password ?? undefined,
    avatar_url: user.avatar_url ?? user.avatar ?? '',
    token: token ?? extractToken(user, raw),
  };
}

export async function apiRequest<T>(path: string, init: RequestInit = {}) {
  let response: Response;
  const method = (init.method ?? 'GET').toUpperCase();
  const url = `${API_BASE_URL}${path}`;
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (isFormData) headers.delete('Content-Type');
  else if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  headers.set('X-localization', i18n.language || 'fr');
  if (path === '/v1/user/login') headers.delete('Authorization');
  else if (currentUser?.token) headers.set('Authorization', `Bearer ${currentUser.token}`);

  try {
    response = await fetch(url, {
      credentials: 'include',
      ...init,
      headers,
    });
  } catch (error) {
    console.error(`[API] ${method} ${path} — erreur réseau`, {
      url,
      error: serializeError(error),
    });
    throw new ApiError('Impossible de joindre le serveur. Verifie ta connexion internet.');
  }

  const contentType = response.headers.get('content-type') ?? '';
  let body: ApiResponse<T> | null = null;
  let rawBody = '';
  try {
    if (contentType.includes('application/json')) body = (await response.json()) as ApiResponse<T>;
    else rawBody = await response.text();
  } catch (error) {
    console.error(`[API] ${method} ${path} — réponse illisible`, {
      url,
      status: response.status,
      contentType,
      error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : error,
    });
    throw new ApiError('La réponse du serveur est invalide.', response.status);
  }

  if (!response.ok || body?.success === false) {
    const message = getErrorMessage(body, 'La requ\u00eate a \u00e9chou\u00e9.');
    console.error(`[API] ${method} ${path} — requête refusée`, {
      url,
      status: response.status,
      message,
      response: body ?? rawBody.slice(0, 2000),
    });
    throw new ApiError(message, response.status);
  }

  if (!body) {
    console.error(`[API] ${method} ${path} — réponse non JSON`, {
      url,
      status: response.status,
      contentType,
      response: rawBody.slice(0, 2000),
    });
    throw new ApiError('La r\u00e9ponse du serveur est invalide.', response.status);
  }

  return body;
}

export async function apiUpload<T>(
  path: string,
  file: { uri: string; name: string; mimeType?: string },
  options: { fieldName: string; parameters?: Record<string, string> },
) {
  const method = 'POST';
  const url = `${API_BASE_URL}${path}`;
  const form = new FormData();
  Object.entries(options.parameters ?? {}).forEach(([key, value]) => form.append(key, value));
  form.append(options.fieldName, {
    uri: file.uri,
    name: file.name,
    type: file.mimeType || 'application/octet-stream',
  } as unknown as Blob);

  return new Promise<ApiResponse<T>>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.timeout = 120_000;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('X-localization', i18n.language || 'fr');
    if (currentUser?.token) xhr.setRequestHeader('Authorization', `Bearer ${currentUser.token}`);

    xhr.onload = () => {
      let body: ApiResponse<T>;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) as ApiResponse<T> : {};
      } catch (error) {
        console.error(`[API upload] ${method} ${path} — réponse illisible`, {
          status: xhr.status,
          response: xhr.responseText?.slice(0, 2000),
          error: serializeError(error),
        });
        reject(new ApiError('La réponse du serveur est invalide.', xhr.status));
        return;
      }

      if (xhr.status < 200 || xhr.status >= 300 || body.success === false) {
        const message = getErrorMessage(body, 'L’envoi du fichier a échoué.');
        console.error(`[API upload] ${method} ${path} — requête refusée`, {
          status: xhr.status,
          message,
          response: body,
        });
        reject(new ApiError(message, xhr.status));
        return;
      }
      resolve(body);
    };

    const rejectTransport = (kind: string) => {
      console.error(`[API upload] ${method} ${path} — ${kind}`, {
        status: xhr.status,
        readyState: xhr.readyState,
        file: { scheme: file.uri.split(':', 1)[0], name: file.name, mimeType: file.mimeType },
      });
      reject(new ApiError(kind === 'délai dépassé'
        ? 'L’envoi du fichier a pris trop de temps. Réessayez.'
        : 'Impossible d’envoyer le fichier au serveur. Réessayez ou choisissez un autre fichier.'));
    };
    xhr.onerror = () => rejectTransport('erreur réseau native');
    xhr.ontimeout = () => rejectTransport('délai dépassé');
    xhr.onabort = () => rejectTransport('envoi annulé');
    xhr.send(form);
  });
}

export async function signIn(identifier: string, password: string) {
  const body = await apiRequest<UserPayload>('/v1/user/login', {
    method: 'POST',
    body: JSON.stringify({
      username: identifier.trim(),
      password,
    }),
  });

  const data = body.data as unknown;
  const userData = (Array.isArray(data) ? data[0] : data) as UserPayload | undefined;
  const token = userData?.api_token?.trim().replace(/^Bearer\s+/i, '');
  if (!token) throw new ApiError('La réponse LOGIN ne contient pas data.api_token. Veuillez réessayer.');
  currentUser = normalizeUser(data, token);
  await persistSession(currentUser);
  return currentUser;
}

export async function signInAsVisitor(username: string) {
  const body = await apiRequest<UserPayload>(`/v1/user/username/${encodeURIComponent(username.trim())}`);

  currentUser = { ...normalizeUser(body.data), isVisitor: true };
  await persistSession(currentUser);
  return currentUser;
}

export async function signUp(data: Partial<Pick<AppUser, 'firstname' | 'lastname' | 'email' | 'phone' | 'password'>> & Pick<AppUser, 'username'>) {
  const password = data.password?.trim() ?? '';
  const payload: Record<string, string> = {
    username: data.username.trim().toLowerCase(),
  };

  if (data.firstname?.trim()) {
    payload.firstname = data.firstname.trim();
  }

  if (data.lastname?.trim()) {
    payload.lastname = data.lastname.trim();
  }

  if (data.email?.trim()) {
    payload.email = data.email.trim().toLowerCase();
  }

  if (data.phone?.trim()) {
    payload.phone = data.phone.trim();
  }

  if (password) {
    payload.password = password;
    payload.password_confirmation = password;
    payload.confirm_password = password;
  }

  const body = await apiRequest<SignUpResponseData>('/v1/user', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  const signupData = body.data as unknown;
  const signupToken = extractToken(body, signupData, body.data?.user);
  if (!signupToken && password) return signIn(payload.username, password);
  if (!signupToken) throw new ApiError('Le serveur n’a pas fourni de token d’accès pour ce compte. Connectez-vous.');
  currentUser = normalizeUser(body.data?.user ?? body.data, signupToken);
  await persistSession(currentUser);
  return currentUser;
}

export async function signOut() {
  currentUser = null;
  await persistSession(null);
}

export function getCurrentUser() {
  return currentUser ?? fallbackUser;
}

export async function updateCurrentUser(values: Partial<AppUser>) {
  if (!currentUser) return;
  currentUser = { ...currentUser, ...values };
  await persistSession(currentUser);
}

/** A session is kept for the whole lifetime of the application.  Routing must
 * use this instead of treating the welcome screen as a logout action. */
export function hasActiveSession() {
  return currentUser !== null;
}
