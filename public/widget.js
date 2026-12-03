(async () => {
  const script = document.currentScript;
  if (!script || document.querySelector('[data-vitazza-chat]')) return;
  const origin = new URL(script.src).origin;
  const tenant = script.dataset.tenant;
  const params = new URLSearchParams(tenant ? { tenant } : {});
  const configUrl = new URL('/api/v1/widget/config', origin);
  configUrl.search = params.toString();
  const response = await fetch(configUrl, { credentials: 'omit' });
  if (!response.ok) return;
  const { enabled, branding } = await response.json();
  if (!enabled || !branding) return;

  const style = document.createElement('style');
  style.textContent = `
    .vitazza-chat-launcher {
      position: fixed; z-index: 2147483647; right: 20px; bottom: 20px;
      display: inline-flex; align-items: center; gap: 11px; max-width: calc(100vw - 32px);
      min-height: 64px; padding: 8px 13px 8px 8px; border: 1px solid #ffffff50; border-radius: 999px;
      color: #fff; background: linear-gradient(135deg, color-mix(in srgb, var(--chat-primary), black 46%), color-mix(in srgb, var(--chat-secondary), black 46%));
      box-shadow: 0 10px 28px #102e2450, inset 0 1px #ffffff38;
      font: 600 14px/1.2 Inter, system-ui, sans-serif; text-align: left; cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: transform 180ms ease, box-shadow 180ms ease, filter 180ms ease;
      animation: vitazza-chat-appear 420ms cubic-bezier(.2,.8,.2,1) both;
    }
    .vitazza-chat-launcher:hover {
      transform: translateY(-3px); filter: brightness(1.04);
      box-shadow: 0 14px 34px #102e245c, inset 0 1px #ffffff45;
    }
    .vitazza-chat-launcher:active { transform: translateY(-1px) scale(.98); }
    .vitazza-chat-launcher:focus-visible { outline: 3px solid #a8e7c2; outline-offset: 4px; }
    .vitazza-chat-launcher__mark {
      display: grid; width: 46px; height: 46px; flex: none; place-items: center;
      overflow: hidden; border: 1px solid #ffffff80; border-radius: 50%;
      background: #ffffffed; color: color-mix(in srgb, var(--chat-primary), black 46%);
    }
    .vitazza-chat-launcher__mark img { display: block; width: 29px; height: 29px; object-fit: contain; }
    .vitazza-chat-launcher__mark svg { width: 23px; height: 23px; }
    .vitazza-chat-launcher__copy { display: grid; min-width: 0; gap: 3px; }
    .vitazza-chat-launcher__copy strong {
      overflow: hidden; font-size: 13px; font-weight: 750; letter-spacing: -.01em;
      text-overflow: ellipsis; white-space: nowrap;
    }
    .vitazza-chat-launcher__copy small {
      display: flex; align-items: center; gap: 6px; overflow: hidden;
      color: #ffffffd9; font-size: 11px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap;
    }
    .vitazza-chat-launcher__action {
      display: grid; width: 30px; height: 30px; flex: none; place-items: center;
      border: 1px solid #ffffff55; border-radius: 50%; background: #ffffff16;
      transition: transform 180ms ease, background 180ms ease;
    }
    .vitazza-chat-launcher__action svg { width: 15px; height: 15px; }
    .vitazza-chat-launcher:hover .vitazza-chat-launcher__action { transform: translateX(2px); background: #ffffff26; }
    .vitazza-chat-launcher[aria-expanded="true"] .vitazza-chat-launcher__action { transform: rotate(45deg); }
    .vitazza-chat-panel {
      position: fixed; z-index: 2147483646; right: 20px; bottom: 98px;
      width: min(420px, calc(100vw - 32px)); height: min(680px, calc(100vh - 120px));
      height: min(680px, calc(100dvh - 120px));
      border: 1px solid #dce7de; border-radius: 20px; box-shadow: 0 18px 48px #163f2f38;
    }
    .vitazza-chat-launcher[data-position="left"], .vitazza-chat-panel[data-position="left"] { right: auto; left: 20px; }
    .vitazza-chat-panel[hidden] { display: none; }
    @keyframes vitazza-chat-appear {
      from { opacity: 0; transform: translateY(10px) scale(.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @media (max-width: 480px) {
      .vitazza-chat-launcher[data-position="left"], .vitazza-chat-panel[data-position="left"] { right: auto; left: 14px; }
      .vitazza-chat-launcher { right: 14px; bottom: 14px; }
      .vitazza-chat-panel {
        right: 14px; bottom: 88px; width: calc(100vw - 28px);
        height: min(680px, calc(100vh - 106px));
        height: min(680px, calc(100dvh - 106px)); border-radius: 17px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .vitazza-chat-launcher { animation: none; transition: none; }
      .vitazza-chat-launcher__action { transition: none; }
    }
  `;
  document.head.append(style);

  const label = 'Atendimento ' + branding.name;
  const panel = document.createElement('iframe');
  const position = branding.widgetPosition === 'left' ? 'left' : 'right';
  const launcherLabel = branding.widgetLauncherLabel?.trim() || 'Fale com a equipe';
  panel.dataset.position = position;
  panel.id = 'vitazza-chat-panel';
  panel.title = label;
  panel.className = 'vitazza-chat-panel';
  const widgetUrl = new URL('/widget', origin);
  widgetUrl.search = params.toString();
  // The panel is only mounted on first open so the host page pays no cost for a closed chat.
  panel.loading = 'lazy';
  panel.hidden = true;
  panel.setAttribute('aria-hidden', 'true');
  panel.style.backgroundColor = branding.theme === 'dark' ? '#141414' : '#fff';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'vitazza-chat-launcher';
  button.dataset.position = position;
  button.dataset.vitazzaChat = '';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', panel.id);
  button.setAttribute('aria-label', 'Abrir atendimento ' + branding.name);
  button.style.setProperty('--chat-primary', branding.primaryColor || '#176548');
  button.style.setProperty('--chat-secondary', branding.secondaryColor || '#0f766e');

  const mark = document.createElement('span');
  mark.className = 'vitazza-chat-launcher__mark';
  mark.setAttribute('aria-hidden', 'true');
  if (branding.logoUrl) {
    const img = document.createElement('img');
    img.src = new URL(branding.logoUrl, origin).href;
    img.referrerPolicy = 'no-referrer';
    img.alt = '';
    mark.append(img);
  } else {
    mark.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/></svg>';
  }

  const copy = document.createElement('span');
  copy.className = 'vitazza-chat-launcher__copy';
  const title = document.createElement('strong');
  title.textContent = launcherLabel;
  const subtitle = document.createElement('small');
  const subtitleText = document.createElement('span');
  subtitleText.textContent = label;
  subtitle.append(subtitleText);
  copy.append(title, subtitle);

  const action = document.createElement('span');
  action.className = 'vitazza-chat-launcher__action';
  action.setAttribute('aria-hidden', 'true');
  const openIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M7 7h10v10"/></svg>';
  const closeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  action.innerHTML = openIcon;
  button.append(mark, copy, action);

  button.onclick = () => {
    const open = panel.hidden;
    if (open && !panel.isConnected) {
      panel.src = widgetUrl.href;
      button.before(panel);
    }
    panel.hidden = !open;
    panel.setAttribute('aria-hidden', String(!open));
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', (open ? 'Fechar atendimento ' : 'Abrir atendimento ') + branding.name);
    title.textContent = open ? 'Fechar conversa' : launcherLabel;
    action.innerHTML = open ? closeIcon : openIcon;
    if (open && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && typeof panel.animate === 'function') {
      panel.animate([
        { opacity: 0, transform: 'translateY(10px) scale(.985)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
  };
  document.body.append(button);
})().catch(error => {
  console.error('[Circle Atendimento] Não foi possível carregar o widget.', error);
});
