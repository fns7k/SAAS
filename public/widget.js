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
  const label = 'Atendimento ' + branding.name;
  const panel = document.createElement('iframe');
  panel.title = label;
  const widgetUrl = new URL('/widget', origin);
  widgetUrl.search = params.toString();
  panel.src = widgetUrl.href;
  panel.loading = 'lazy';
  panel.hidden = true;
  panel.style.cssText = 'position:fixed;bottom:5rem;right:1rem;width:min(420px,calc(100vw - 2rem));height:min(680px,calc(100dvh - 6rem));border:1px solid #dce7de;border-radius:20px;background:#fff;box-shadow:0 14px 42px #163f2f30;z-index:2147483646';
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.vitazzaChat = '';
  button.textContent = label;
  button.setAttribute('aria-expanded', 'false');
  button.style.cssText = 'position:fixed;bottom:1rem;right:1rem;min-height:46px;padding:.8rem 1.15rem;border:1px solid #358367;border-radius:24px;background:#176548;color:white;box-shadow:0 6px 18px #163f2f33;font:650 14px system-ui;cursor:pointer;z-index:2147483647';
  button.style.backgroundColor = branding.primaryColor;
  button.style.borderColor = branding.secondaryColor;
  panel.style.backgroundColor = branding.theme === 'dark' ? '#15211c' : '#fff';
  if (branding.logoUrl) {
    const img = document.createElement('img');
    img.src = new URL(branding.logoUrl, origin).href;
    img.referrerPolicy = 'no-referrer';
    img.alt = '';
    img.style.cssText = 'display:inline-block;width:22px;height:22px;object-fit:contain;vertical-align:middle;margin-right:.5rem';
    button.prepend(img);
  }
  button.onclick = () => {
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  };
  document.body.append(panel, button);
})().catch(() => {});
