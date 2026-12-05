import { getLang } from './i18n.js';

const h = React.createElement;
const useState = React.useState as <T>(value: T | (() => T)) => [T, (next: T | ((previous: T) => T)) => void];
const useEffect = React.useEffect as (effect: () => void | (() => void), deps?: unknown[]) => void;
const useRef = React.useRef as <T>(value: T) => { current: T };

type ApiResult = { ok: boolean; status: number; data: any };
type Connection = {
  id: string; displayName: string; adapterId: string; baseUrl: string; modelId: string;
  status: 'untested' | 'connected' | 'error'; lastTestedAt?: string | null; lastErrorCode?: string | null;
};
type CoachSettings = {
  selectedConnectionId: string | null; coachBehavior: string; memoryMode: 'hybrid' | 'persistent' | 'private_only';
  providerSelection: 'manual'; shareChessContext: boolean; providerConsent: boolean;
  defaultOutputTokens: number; dailyRequestLimit: number; maxParallelRequests: number;
};
type ChatMessage = { id?: string; role: 'user' | 'assistant'; content: string; created_at?: string };
type Conversation = { id: string; title: string; updated_at?: string; created_at?: string };

const DEFAULT_SETTINGS: CoachSettings = {
  selectedConnectionId: null, coachBehavior: 'both', memoryMode: 'hybrid',
  providerSelection: 'manual', shareChessContext: false, providerConsent: false,
  defaultOutputTokens: 600, dailyRequestLimit: 50, maxParallelRequests: 2,
};

async function request(url: string, method: string = 'GET', body?: unknown): Promise<ApiResult> {
  try {
    const response = await fetch(url, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: 'NETWORK_ERROR' } };
  }
}

function errorMessage(code: string, en: boolean): string {
  const he: Record<string, string> = {
    DISABLED: 'מאמן ה-AI עדיין לא הופעל בשרת.',
    UNAUTHENTICATED: 'צריך להתחבר מחדש.',
    AI_SETTINGS_CHANGED: 'הגדרות המאמן השתנו. בדוק אותן ושלח מחדש באופן ידני.',
    AI_PROVIDER_CONSENT_REQUIRED: 'לפני שליחת שאלה צריך לאשר שליחת תוכן לספק שבחרת.',
    AI_PROVIDER_NOT_SELECTED: 'בחר חיבור API לפני תחילת השיחה.',
    AI_CONNECTION_NOT_TESTED: 'צריך לבדוק את החיבור בהצלחה לפני השימוש בו.',
    AI_DAILY_LIMIT_REACHED: 'הגעת למכסת הבקשות היומית שהוגדרה.',
    AI_PARALLEL_LIMIT_REACHED: 'כבר פועלות בקשות במקביל. המתן לסיום ונסה שוב.',
    AI_MEMORY_PRIVATE_MODE: 'הזיכרון מוגדר כפרטי בלבד, לכן לא נשמרת היסטוריה.',
    AI_CHESS_FEN_INVALID: 'העמדה שנשלחה אינה תקינה.',
    AI_CHESS_ENGINE_UNAVAILABLE: 'מנוע השחמט המקומי אינו זמין כרגע.',
    AI_PROVIDER_URL_INVALID: 'כתובת השרת אינה תקינה או אינה נתמכת.',
    AI_PROVIDER_ADAPTER_UNSUPPORTED: 'כרגע נתמכים חיבורים בתקן OpenAI-compatible Chat Completions בלבד.',
    connection_limit_reached: 'אפשר לשמור עד 10 חיבורי API.',
    provider_not_selected: 'בחר ספק לפני מתן הסכמה לשליחת תוכן.',
    NETWORK_ERROR: 'לא הצלחתי להתחבר לשרת. בדוק את החיבור ונסה שוב.',
  };
  const enText: Record<string, string> = {
    DISABLED: 'The AI Coach has not been enabled on the server yet.',
    UNAUTHENTICATED: 'Please sign in again.',
    AI_SETTINGS_CHANGED: 'Coach settings changed. Review them and send again manually.',
    AI_PROVIDER_CONSENT_REQUIRED: 'Approve sending content to your selected provider before sending a question.',
    AI_PROVIDER_NOT_SELECTED: 'Select an API connection before starting a chat.',
    AI_CONNECTION_NOT_TESTED: 'Test the connection successfully before using it.',
    AI_DAILY_LIMIT_REACHED: 'You have reached the configured daily request limit.',
    AI_PARALLEL_LIMIT_REACHED: 'Your parallel request limit is currently in use. Wait and try again.',
    AI_MEMORY_PRIVATE_MODE: 'Memory is Private Only, so conversation history is not stored.',
    AI_CHESS_FEN_INVALID: 'The supplied position is invalid.',
    AI_CHESS_ENGINE_UNAVAILABLE: 'The local chess engine is currently unavailable.',
    AI_PROVIDER_URL_INVALID: 'The server URL is invalid or unsupported.',
    AI_PROVIDER_ADAPTER_UNSUPPORTED: 'Only OpenAI-compatible Chat Completions connections are supported right now.',
    connection_limit_reached: 'You can save up to 10 API connections.',
    provider_not_selected: 'Select a provider before giving consent to send content.',
    NETWORK_ERROR: 'Could not reach the server. Check your connection and try again.',
  };
  return (en ? enText : he)[code] || (en ? 'The request failed. Please check the connection and try again.' : 'הבקשה נכשלה. בדוק את החיבור ונסה שוב.');
}

export function AICoachPage({
  user, currentFen, onBack, onOpenAccount, Brand, LangButton, AccountButton,
}: {
  user: { id?: string } | null;
  currentFen?: string | null;
  onBack: () => void;
  onOpenAccount: () => void;
  Brand: typeof React.Component;
  LangButton: typeof React.Component;
  AccountButton: typeof React.Component;
}) {
  const [language, setLanguage] = useState(getLang());
  const [connections, setConnections] = useState<Connection[]>([]);
  const [settings, setSettings] = useState<CoachSettings>(DEFAULT_SETTINGS);
  const [savedSettings, setSavedSettings] = useState<CoachSettings>(DEFAULT_SETTINGS);
  const sending = useRef(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memoryNotes, setMemoryNotes] = useState('');
  const [question, setQuestion] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [modelId, setModelId] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState<'info' | 'error' | 'success'>('info');
  const [lastUsage, setLastUsage] = useState<any>(null);
  const [lastEvidence, setLastEvidence] = useState<any>(null);
  const [moveChecks, setMoveChecks] = useState<any[]>([]);
  const [memorySaved, setMemorySaved] = useState<boolean | null>(null);
  const requestGeneration = useRef(0);
  const selectedConnection = connections.find(item => item.id === settings.selectedConnectionId) || null;
  const privateOnly = savedSettings.memoryMode === 'private_only';
  const settingsDirty = settings.providerConsent !== savedSettings.providerConsent || settings.shareChessContext !== savedSettings.shareChessContext || settings.memoryMode !== savedSettings.memoryMode || settings.selectedConnectionId !== savedSettings.selectedConnectionId;
  const canChat = Boolean(savedSettings.providerConsent && selectedConnection?.status === 'connected' && !settingsDirty && !loading && !saving && !chatBusy);
  function applySavedSettings(next: CoachSettings) { setSettings(next); setSavedSettings(next); }

  const text = (he: string, en: string) => language === 'en' ? en : he;
  const notify = (value: string, kind: 'info' | 'error' | 'success' = 'info') => {
    setMessage(value);
    setMessageKind(kind);
  };

  async function loadConversations() {
    const result = await request('/api/ai-coach?action=conversations');
    if (result.ok) setConversations(Array.isArray(result.data?.conversations) ? result.data.conversations : []);
    else if (result.status !== 409) notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
  }

  async function loadSettingsAndConnections() {
    const [connectionResult, settingsResult, memoryResult] = await Promise.all([
      request('/api/ai-connections?action=list'),
      request('/api/ai-connections?action=settings'),
      request('/api/ai-coach?action=memory'),
    ]);
    if (!connectionResult.ok) {
      notify(errorMessage(connectionResult.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    setConnections(Array.isArray(connectionResult.data?.connections) ? connectionResult.data.connections : []);
    if (settingsResult.ok) applySavedSettings({ ...DEFAULT_SETTINGS, ...(settingsResult.data?.settings || {}) });
    else notify(errorMessage(settingsResult.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
    if (memoryResult.ok) setMemoryNotes(typeof memoryResult.data?.notes === 'string' ? memoryResult.data.notes : '');
    await loadConversations();
  }

  useEffect(() => {
    const onLanguage = () => setLanguage(getLang());
    window.addEventListener('tabia-language-change', onLanguage);
    return () => window.removeEventListener('tabia-language-change', onLanguage);
  }, []);

  useEffect(() => {
    let active = true;
    const generation = ++requestGeneration.current;
    setLoading(true);
    loadSettingsAndConnections().finally(() => {
      if (active && requestGeneration.current === generation) setLoading(false);
    });
    return () => { active = false; };
  }, [user?.id]);

  async function refreshConnections() {
    const result = await request('/api/ai-connections?action=list');
    if (result.ok) setConnections(Array.isArray(result.data?.connections) ? result.data.connections : []);
  }

  async function addConnection() {
    if (!displayName.trim() || !baseUrl.trim() || !modelId.trim() || !apiKey.trim()) {
      notify(text('צריך למלא שם, כתובת, מזהה מודל ומפתח API.', 'Enter a name, URL, model ID and API key.'), 'error');
      return;
    }
    setSaving(true);
    notify(text('שומר את החיבור בהצפנה בצד השרת...', 'Saving the connection encrypted on the server...'));
    const result = await request('/api/ai-connections?action=create', 'POST', {
      displayName, baseUrl, modelId, apiKey,
      adapterId: 'openai-compatible-chat-completions',
    });
    setSaving(false);
    setApiKey('');
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    setDisplayName(''); setBaseUrl(''); setModelId('');
    await refreshConnections();
    notify(text('החיבור נשמר. עכשיו בדוק אותו לפני הבחירה.', 'Connection saved. Test it before selecting it.'), 'success');
  }

  async function testConnection(id: string) {
    setSaving(true);
    notify(text('שולח בדיקת חיבור קצרה ללא נתוני שחמט אישיים...', 'Sending a short connection test without personal chess data...'));
    const result = await request('/api/ai-connections?action=test', 'POST', { connectionId: id });
    setSaving(false);
    await refreshConnections();
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    notify(text('החיבור עובד. אפשר לבחור אותו כעת.', 'Connection works. You can select it now.'), 'success');
  }

  async function selectConnection(id: string) {
    setSaving(true);
    const result = await request('/api/ai-connections?action=select', 'POST', { connectionId: id });
    setSaving(false);
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    if (result.data?.settings) applySavedSettings({ ...DEFAULT_SETTINGS, ...result.data.settings });
    else await loadSettingsAndConnections();
    setConversationId(null); setMessages([]);
    notify(text('הספק נבחר. נדרשת הסכמה חדשה לשליחת תוכן לספק הזה.', 'Provider selected. New consent is required for this provider.'), 'success');
  }

  async function deleteConnection(id: string) {
    if (!window.confirm(text('למחוק את חיבור ה-API הזה? המפתח המוצפן יימחק.', 'Delete this API connection? Its encrypted key will be deleted.'))) return;
    setSaving(true);
    const result = await request('/api/ai-connections?id=' + encodeURIComponent(id), 'DELETE');
    setSaving(false);
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    await loadSettingsAndConnections();
    notify(text('החיבור נמחק.', 'Connection deleted.'), 'success');
  }

  async function saveSettings() {
    setSaving(true);
    const result = await request('/api/ai-connections?action=settings', 'POST', {
      providerConsent: settings.providerConsent,
      shareChessContext: settings.shareChessContext,
      memoryMode: settings.memoryMode,
    });
    setSaving(false);
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    const nextSettings = { ...DEFAULT_SETTINGS, ...(result.data?.settings || {}) };
    applySavedSettings(nextSettings);
    if (nextSettings.memoryMode === 'private_only') {
      setConversations([]); setConversationId(null); setMessages([]); setMemoryNotes('');
    } else {
      if (savedSettings.memoryMode === 'private_only') { setConversationId(null); setMessages([]); }
      await loadConversations();
      const memoryResult = await request('/api/ai-coach?action=memory');
      if (memoryResult.ok) setMemoryNotes(typeof memoryResult.data?.notes === 'string' ? memoryResult.data.notes : '');
    }
    notify(text('ההגדרות נשמרו.', 'Settings saved.'), 'success');
  }

  async function loadConversation(id: string, preserveMetadata: boolean = false) {
    const result = await request('/api/ai-coach?action=messages&conversationId=' + encodeURIComponent(id));
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    setConversationId(id);
    setMessages(Array.isArray(result.data?.messages) ? result.data.messages : []);
    if (!preserveMetadata) { setLastUsage(null); setLastEvidence(null); setMoveChecks([]); }
  }

  function newConversation() {
    setConversationId(null);
    setMessages([]);
    setLastUsage(null); setLastEvidence(null); setMoveChecks([]);
    notify(text('שיחה חדשה מוכנה.', 'A new conversation is ready.'));
  }

  async function sendQuestion() {
    const prompt = question.trim();
    if (!prompt || sending.current || chatBusy || loading || saving) return;
    if (settingsDirty) { notify(text('יש לשמור את שינויי הפרטיות לפני שליחת שאלה.', 'Save privacy changes before sending a question.'), 'error'); return; }
    if (!savedSettings.providerConsent) {
      notify(text('צריך לאשר קודם שליחת תוכן לספק שבחרת.', 'First approve sending content to your selected provider.'), 'error');
      return;
    }
    if (!selectedConnection || selectedConnection.status !== 'connected') {
      notify(text('בחר חיבור שנבדק בהצלחה.', 'Select a connection that passed its test.'), 'error');
      return;
    }
    sending.current = true;
    setChatBusy(true); setMessage(''); setMemorySaved(null);
    try {
    const body: any = { question: prompt, expectedSettings: { connectionId: savedSettings.selectedConnectionId, baseUrl: selectedConnection.baseUrl, modelId: selectedConnection.modelId, memoryMode: savedSettings.memoryMode, shareChessContext: savedSettings.shareChessContext } };
    if (conversationId && !privateOnly) body.conversationId = conversationId;
    if (privateOnly) body.privateHistory = messages.slice(-6).map(({role,content}) => ({role,content:content.slice(0,600)}));
    if (savedSettings.shareChessContext && currentFen) body.chessContext = { fen: currentFen };
    const result = await request('/api/ai-coach?action=chat', 'POST', body);
    if (!result.ok) {
      if (result.data?.error === 'AI_SETTINGS_CHANGED') await loadSettingsAndConnections();
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    setQuestion('');
    setLastUsage(result.data?.usage || null);
    setLastEvidence(result.data?.chessEvidence || null);
    setMoveChecks(Array.isArray(result.data?.moveChecks) ? result.data.moveChecks : []);
    setMemorySaved(result.data?.memorySaved === true);
    if (privateOnly || result.data?.memorySaved !== true) {
      if (!privateOnly && result.data?.conversationId) setConversationId(result.data.conversationId);
      setMessages(previous => [
        ...previous,
        { role: 'user', content: prompt },
        { role: 'assistant', content: String(result.data?.answer || '') },
      ]);
    } else if (result.data?.conversationId) {
      setConversationId(result.data.conversationId);
      await loadConversation(result.data.conversationId, true);
      await loadConversations();
    }
    notify(result.data?.memorySaved === false && !privateOnly
      ? text('התשובה התקבלה, אך לא הצלחתי לשמור את היסטוריית השיחה.', 'Answer received, but the conversation history could not be saved.')
      : text('המאמן השיב.', 'The coach replied.'), result.data?.memorySaved === false && !privateOnly ? 'error' : 'success');
    } finally { sending.current = false; setChatBusy(false); }
  }

  async function saveMemoryNotes() {
    setSaving(true);
    const result = await request('/api/ai-coach?action=memory', 'POST', { notes: memoryNotes });
    setSaving(false);
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    setMemoryNotes(result.data?.notes || '');
    notify(text('פתקי הזיכרון נשמרו.', 'Memory notes saved.'), 'success');
  }

  async function deleteCurrentConversation() {
    if (!conversationId) return;
    if (!window.confirm(text('למחוק את השיחה הזו ואת כל ההודעות שלה?', 'Delete this conversation and all its messages?'))) return;
    const result = await request('/api/ai-coach?action=conversation&conversationId=' + encodeURIComponent(conversationId), 'DELETE');
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    newConversation();
    await loadConversations();
    notify(text('השיחה נמחקה.', 'Conversation deleted.'), 'success');
  }

  async function purgeMemory() {
    if (!window.confirm(text('למחוק את כל השיחות ואת כל פתקי הזיכרון השמורים בחשבון? הפעולה אינה הפיכה.', 'Delete all saved conversations and memory notes for this account? This cannot be undone.'))) return;
    const result = await request('/api/ai-coach?action=all-memory', 'DELETE');
    if (!result.ok) {
      notify(errorMessage(result.data?.error || 'NETWORK_ERROR', language === 'en'), 'error');
      return;
    }
    setConversations([]); setConversationId(null); setMessages([]); setMemoryNotes('');
    notify(text('כל הזיכרון השמור נמחק.', 'All saved memory was deleted.'), 'success');
  }

  const header = h('header', { className: 'topbar' },
    h(Brand, { section: 'Veyra AI Coach' }),
    h('div', { className: 'top-actions' },
      h(LangButton),
      h(AccountButton, { user, onOpen: onOpenAccount }),
      h('button', { onClick: onBack }, text('חזרה', 'Back'))));

  const connectionCards = connections.map(connection => {
    const isSelected = settings.selectedConnectionId === connection.id;
    const statusLabel = connection.status === 'connected' ? text('מחובר', 'Connected')
      : connection.status === 'error' ? text('שגיאה', 'Error') : text('טרם נבדק', 'Not tested');
    return h('article', { className: 'ai-connection-card', key: connection.id },
      h('div', { className: 'ai-connection-card-head' },
        h('strong', null, connection.displayName),
        h('span', { className: 'ai-status-pill ' + (connection.status === 'connected' ? 'is-connected' : connection.status === 'error' ? 'is-error' : '') }, statusLabel)),
      h('div', { className: 'ai-connection-meta' }, connection.modelId, h('span', null, connection.baseUrl)),
      isSelected && h('span', { className: 'ai-selected-label' }, text('הספק הנבחר', 'Selected provider')),
      h('div', { className: 'ai-connection-actions' },
        !isSelected && h('button', { disabled: saving || chatBusy || connection.status !== 'connected', onClick: () => selectConnection(connection.id) }, text('בחר ספק', 'Select')),
        h('button', { disabled: saving || chatBusy, onClick: () => testConnection(connection.id) }, text('בדוק חיבור', 'Test connection')),
        h('button', { disabled: saving || chatBusy, className: 'ai-danger-button', onClick: () => deleteConnection(connection.id) }, text('מחק', 'Delete'))));
  });

  return h('div', { className: 'app-shell ai-coach-page', dir: language === 'en' ? 'ltr' : 'rtl' },
    header,
    h('main', { className: 'content ai-coach-content' },
      h('section', { className: 'hero-row ai-coach-hero' },
        h('div', null,
          h('span', { className: 'eyebrow' }, 'VEYRA AI COACH'),
          h('h1', null, text('המאמן האישי שלך לשחמט', 'Your personal chess coach')),
          h('p', { className: 'muted' }, text('חבר מודל משלך, קבע מה מותר לו לראות, ושאל שאלות על שחמט ועל המשחקים שלך. שיחות זמינות כעת; אימון יוזם עדיין בפיתוח.', 'Connect your own model, control what it can see, and ask about chess and your games. Chat is available now; proactive coaching is still in development.')))),
      message && h('div', { className: 'ai-coach-notice ' + messageKind, role: 'status' }, message),
      loading ? h('section', { className: 'panel ai-coach-loading' }, text('טוען את הגדרות המאמן...', 'Loading coach settings...')) :
      h('div', { className: 'ai-coach-layout' },
        h('aside', { className: 'ai-coach-sidebar' },
          h('section', { className: 'panel ai-coach-panel' },
            h('div', { className: 'ai-panel-heading' }, h('h2', null, text('חיבור API חדש', 'New API connection')), h('span', null, connections.length + '/10')),
            h('p', { className: 'muted' }, text('כרגע נתמכים שרתים בתקן OpenAI-compatible Chat Completions. מפתחות נשמרים מוצפנים בצד השרת ואינם חוזרים לדפדפן.', 'Currently supports OpenAI-compatible Chat Completions servers. Keys are encrypted server-side and never returned to the browser.')),
            h('label', null, text('שם החיבור', 'Connection name'), h('input', { value: displayName, maxLength: 80, onChange: (e: any) => setDisplayName(e.target.value), placeholder: text('למשל Gemini Flash', 'e.g. Gemini Flash') })),
            h('label', null, text('כתובת API בסיסית', 'Base API URL'), h('input', { value: baseUrl, maxLength: 2048, onChange: (e: any) => setBaseUrl(e.target.value), placeholder: 'https://api.example.com/v1', dir: 'ltr', autoComplete: 'url' })),
            h('label', null, text('מזהה מודל', 'Model ID'), h('input', { value: modelId, maxLength: 200, onChange: (e: any) => setModelId(e.target.value), placeholder: 'model-id', dir: 'ltr', autoComplete: 'off' })),
            h('label', null, text('מפתח API', 'API key'), h('input', { type: 'password', value: apiKey, maxLength: 8192, onChange: (e: any) => setApiKey(e.target.value), placeholder: '••••••••••••', autoComplete: 'new-password' })),
            h('button', { className: 'primary', disabled: saving || chatBusy || connections.length >= 10, onClick: addConnection }, saving ? text('שומר...', 'Saving...') : text('שמור חיבור', 'Save connection'))),
          h('section', { className: 'panel ai-coach-panel' },
            h('h2', null, text('החיבורים שלי', 'My connections')),
            connections.length ? connectionCards : h('p', { className: 'muted' }, text('עדיין לא הוספת חיבור API.', 'You have not added an API connection yet.'))),
          h('section', { className: 'panel ai-coach-panel' },
            h('h2', null, text('פרטיות והגדרות', 'Privacy and settings')),
            h('p', { className: 'muted' }, text('ההסכמה קשורה לספק המסוים שבחרת. החלפת ספק או שינוי כתובת/מודל מבטלים אותה.', 'Consent is tied to the provider you selected. Switching providers or changing the endpoint/model revokes it.')),
            h('label', { className: 'ai-toggle-row' },
              h('input', { type: 'checkbox', checked: settings.providerConsent, disabled: saving || chatBusy || !selectedConnection, onChange: (e: any) => setSettings(value => ({ ...value, providerConsent: e.target.checked, shareChessContext: e.target.checked ? value.shareChessContext : false })) }),
              h('span', null, text('אני מסכים לשלוח לספק את השאלות והקשר השיחה המופעל', 'I agree to send my questions and enabled chat context to the selected provider'))),
            h('p', { className: 'ai-privacy-note' }, text('במצב Hybrid נשלחות גם 10 ההודעות האחרונות ופתקי הזיכרון. במצב Private Only השיחה נשארת בזיכרון הדפדפן עד סגירה או שיחה חדשה; עד שש הודעות קצרות מהשיחה הזמנית נשלחות להמשך שיחה, ללא טעינת זיכרון שמור. נתוני שחמט אישיים נשלחים רק אם מפעילים את ההרשאה הנפרדת. אל תכלול סיסמאות או מידע רגיש. מפתח ה-API אינו נשלח בפרומפט. גם במצב פרטי, ספק ה-AI עשוי לשמור את הבקשה לפי המדיניות שלו.', 'Hybrid sends the last 10 messages and saved memory notes too. Private Only sends up to six short messages from the current temporary chat, without loading saved memory or persisting the transcript in Veyra. Personal chess data is sent only when its separate permission is enabled. Do not include passwords or sensitive information. The API key is not placed in the prompt. Even in private mode, the AI provider may retain the request according to its policy.')),
            h('label', { className: 'ai-toggle-row' },
              h('input', { type: 'checkbox', checked: settings.shareChessContext, disabled: saving || chatBusy || !settings.providerConsent, onChange: (e: any) => setSettings(value => ({ ...value, shareChessContext: e.target.checked })) }),
              h('span', null, text('אפשר לשתף נתוני שחמט אישיים', 'Allow sharing personal chess context'))),
            h('p', { className: 'ai-privacy-note' }, text('כאשר מופעל, השרת יכול לשלוח את העמדה הנוכחית ואת סיכום Chess DNA של החשבון שלך. כאשר כבוי, הנתונים האלה לא נשלפים ולא נשלחים.', 'When enabled, the server may send the current position and your account’s Chess DNA summary. When off, those data are neither fetched nor sent.')),
            currentFen && h('p', { className: 'ai-context-available' }, text('זמינה עמדה מהלוח הנוכחי.', 'A position from the current board is available.')),
            h('label', null, text('מצב זיכרון', 'Memory mode'),
              h('select', { value: settings.memoryMode, disabled: saving || chatBusy, onChange: (e: any) => setSettings(value => ({ ...value, memoryMode: e.target.value })) },
                h('option', { value: 'hybrid' }, text('Hybrid: היסטוריה אחרונה + פתקים', 'Hybrid: recent history + notes')),
                h('option', { value: 'private_only' }, text('Private Only: ללא שמירה', 'Private Only: do not save')))),
            h('button', { disabled: saving || chatBusy, onClick: saveSettings }, text('שמור הגדרות', 'Save settings')),
            h('button', { className: 'ai-danger-button', disabled: saving || chatBusy, onClick: purgeMemory }, text('מחק את כל הזיכרון השמור', 'Delete all saved memory'))),
          !privateOnly && h('section', { className: 'panel ai-coach-panel' },
            h('h2', null, text('פתקי זיכרון', 'Memory notes')),
            h('p', { className: 'muted' }, text('כתוב העדפות לימוד שתרצה שהמאמן יזכור. אל תכתוב סיסמאות, מפתחות API או מידע רגיש.', 'Save learning preferences for the coach. Do not include passwords, API keys or sensitive information.')),
            h('textarea', { value: memoryNotes, maxLength: 2000, rows: 4, onChange: (e: any) => setMemoryNotes(e.target.value), placeholder: text('למשל: להסביר בעברית, רעיון אחד בכל פעם.', 'e.g. Explain one idea at a time.') }),
            h('button', { disabled: saving || chatBusy, onClick: saveMemoryNotes }, text('שמור פתקים', 'Save notes'))),
          h('section', { className: 'panel ai-coach-panel' },
            h('div', { className: 'ai-panel-heading' }, h('h2', null, text('שיחות קודמות', 'Previous conversations')), h('button', { disabled: saving || chatBusy, onClick: newConversation }, text('חדשה +', 'New +'))),
            privateOnly ? h('p', { className: 'muted' }, text('מצב Private Only פעיל. שיחות קודמות אינן נטענות.', 'Private Only is active. Previous chats are not loaded.'))
              : conversations.length ? conversations.map(item => h('button', {
                key: item.id, className: 'ai-conversation-item' + (conversationId === item.id ? ' is-active' : ''),
                disabled: saving || chatBusy || settingsDirty, onClick: () => loadConversation(item.id),
              }, h('strong', null, item.title), h('small', null, item.updated_at ? new Date(item.updated_at).toLocaleString(language === 'en' ? 'en-US' : 'he-IL') : '')))
              : h('p', { className: 'muted' }, text('עדיין אין שיחות שמורות.', 'No saved conversations yet.')))),
        h('section', { className: 'panel ai-coach-chat-panel' },
          h('div', { className: 'ai-chat-heading' },
            h('div', null, h('span', { className: 'eyebrow' }, 'CHAT'),
              h('h2', null, text('שיחה עם המאמן', 'Chat with your coach')),
              h('p', { className: 'muted' }, selectedConnection ? selectedConnection.displayName + ' · ' + selectedConnection.modelId : text('לא נבחר ספק', 'No provider selected'))),
            conversationId && !privateOnly && h('button', { className: 'ai-danger-button', disabled: saving || chatBusy, onClick: deleteCurrentConversation }, text('מחק שיחה', 'Delete chat'))),
          settingsDirty && h('div', { className: 'ai-chat-gate' }, text('יש לשמור את שינויי הפרטיות לפני שליחת שאלה.', 'Save privacy changes before sending a question.')),
          !settings.providerConsent && h('div', { className: 'ai-chat-gate' }, text('כדי להתחיל, בחר ספק, בדוק את החיבור ואשר שליחת שאלות לספק.', 'To start, select a provider, test it and approve sending questions to that provider.')),
          settings.providerConsent && selectedConnection?.status !== 'connected' && h('div', { className: 'ai-chat-gate' }, text('החיבור עדיין לא נבדק בהצלחה. בדוק אותו באזור החיבורים.', 'The connection has not passed its test yet. Test it in the connections section.')),
          h('div', { className: 'ai-chat-messages', 'aria-live': 'polite' },
            messages.length ? messages.map((item, index) => h('article', { key: item.id || index, className: 'ai-chat-message ' + item.role },
              h('span', { className: 'ai-chat-role' }, item.role === 'user' ? text('אתה', 'You') : 'Veyra AI Coach'),
              h('p', null, item.content)))
              : h('div', { className: 'ai-chat-empty' },
                h('strong', null, text('מה תרצה להבין בשחמט?', 'What would you like to understand about chess?')),
                h('p', null, text('אפשר לשאול על רעיון טקטי, תוכנית בעמדה, טעות במשחק או מושג שאתה לומד.', 'Ask about a tactic, a plan in a position, a game mistake or a concept you are learning.')))),
          lastEvidence && h('div', { className: 'ai-evidence-card' },
            h('strong', null, text('ראיית מנוע Veyra', 'Veyra engine evidence')),
            h('span', null, text('הערכה מנקודת מבט הלבן', 'Evaluation from White’s perspective') + ': ' + (Number.isFinite(lastEvidence.evaluationCp) ? (lastEvidence.evaluationCp > 0 ? '+' : '') + (lastEvidence.evaluationCp / 100).toFixed(2) : text('לא זמינה', 'not available'))),
            h('span', null, text('מהלך מוביל', 'Top move') + ': ' + lastEvidence.bestMoveUci),
            h('span', null, text('עומק חיפוש', 'Search depth') + ': ' + lastEvidence.depth)),
          moveChecks.some(item => !item.legal) && h('div', { className: 'ai-chat-warning' }, text('Veyra זיהתה הצעת מהלך לא חוקית בתשובת המודל וסימנה אותה.', 'Veyra detected an illegal move suggestion in the model answer and flagged it.')),
          lastUsage && h('p', { className: 'ai-usage-note' }, text('שימוש מדווח', 'Reported usage') + ': ' + (lastUsage.inputTokens ?? '—') + ' input / ' + (lastUsage.outputTokens ?? '—') + ' output tokens'),
          memorySaved === false && !privateOnly && h('p', { className: 'ai-chat-warning' }, text('התשובה התקבלה אך היסטוריית השיחה לא נשמרה.', 'The answer arrived but the conversation history was not saved.')),
          h('form', { className: 'ai-chat-composer', onSubmit: (e: any) => { e.preventDefault(); sendQuestion(); } },
            h('textarea', {
              value: question, rows: 3, maxLength: 4000, disabled: chatBusy,
              onChange: (e: any) => setQuestion(e.target.value),
              onKeyDown: (e: any) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendQuestion(); } },
              placeholder: text('כתוב שאלה למאמן... (Enter לשליחה, Shift+Enter לשורה חדשה)', 'Ask your coach... (Enter to send, Shift+Enter for a new line)'),
            }),
            h('div', { className: 'ai-chat-composer-foot' },
              h('span', { className: 'muted' }, savedSettings.shareChessContext && currentFen ? text('העמדה הנוכחית תשותף', 'Current position will be shared') : text('ללא שיתוף עמדה', 'No board position shared')),
              h('button', { className: 'primary', type: 'submit', disabled: !canChat || !question.trim() }, chatBusy ? text('המאמן חושב...', 'Coach is thinking...') : text('שלח שאלה', 'Send question'))))),
        h('p', { className: 'ai-coach-footer-note' }, text('המאמן משתמש במנוע Veyra לראיות שחמט כאשר עמדה נשלחת. מודל השפה מסביר, הוא אינו מקור האמת לחוקיות מהלכים.', 'The coach uses Veyra’s engine for chess evidence when a position is shared. The language model explains; it is not the authority on move legality.')))));
}
