(() => {
  const script = document.currentScript;
  if (!script || document.querySelector('[data-vitazza-chat]')) return;
  const origin = new URL(script.src).origin;
  const panel = document.createElement('iframe');
  panel.title = 'Atendimento Vitazza';
  panel.src = origin + '/widget';
  panel.loading = 'lazy';
  panel.hidden = true;
  panel.style.cssText = 'position:fixed;bottom:5rem;right:1rem;width:min(420px,calc(100vw - 2rem));height:min(680px,calc(100dvh - 6rem));border:1px solid #dce7de;border-radius:20px;background:#fff;box-shadow:0 14px 42px #163f2f30;z-index:2147483646';
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.vitazzaChat = '';
  button.textContent = 'Atendimento Vitazza';
  button.setAttribute('aria-expanded', 'false');
  button.style.cssText = 'position:fixed;bottom:1rem;right:1rem;min-height:46px;padding:.8rem 1.15rem;border:1px solid #358367;border-radius:24px;background:#176548;color:white;box-shadow:0 6px 18px #163f2f33;font:650 14px system-ui;cursor:pointer;z-index:2147483647';
  button.onclick = () => {
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  };
  document.body.append(panel, button);
})();
