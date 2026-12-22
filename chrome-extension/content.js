(() => {
  const MIN_INTERVAL_MS = 1200;
  const USAGE_SCAN_INTERVAL_MS = 15000;
  let lastRecordedAt = 0;
  let lastOfficialSignature = '';
  let usageScanTimer = null;
  let lastHref = location.href;

  function detectSource() {
    if (location.hostname.includes('aistudio.google.com')) {
      return 'ai-studio-web';
    }
    return 'gemini-web';
  }

  function isUsagePage() {
    return (
      location.hostname.includes('gemini.google.com') &&
      /^\/usage(\/|$|\?)/.test(location.pathname)
    );
  }

  function clampPct(value) {
    return Math.max(0, Math.min(100, Math.round(value)));
  }

  function parsePercentageFromLines(lines) {
    for (const line of lines) {
      const explicitMatch = line.match(
        /(\d+(?:[.,]\d+)?)\s*%\s*(usado|usada|utilizado|used|restante|restantes|disponible|remaining|left)\b/i
      );
      if (explicitMatch) {
        const rawNum = parseFloat(explicitMatch[1].replace(',', '.'));
        const word = explicitMatch[2].toLowerCase();
        if (Number.isNaN(rawNum)) continue;
        if (
          word.startsWith('restante') ||
          word === 'disponible' ||
          word === 'remaining' ||
          word === 'left'
        ) {
          return { remainingPct: clampPct(rawNum), usedPct: clampPct(100 - rawNum) };
        }
        return { remainingPct: clampPct(100 - rawNum), usedPct: clampPct(rawNum) };
      }
    }

    for (const line of lines) {
      const genericMatch = line.match(/(\d+(?:[.,]\d+)?)\s*%/);
      if (genericMatch) {
        const rawNum = parseFloat(genericMatch[1].replace(',', '.'));
        if (!Number.isNaN(rawNum) && rawNum >= 0 && rawNum <= 100) {
          // On gemini.google.com/usage percentages represent usage consumed
          return { remainingPct: clampPct(100 - rawNum), usedPct: clampPct(rawNum) };
        }
      }
    }

    return null;
  }

  function parseResetLine(lines) {
    for (const line of lines) {
      if (/(se\s+restablece|se\s+reinicia|restablece\s+el|resets?\s)/i.test(line)) {
        const cleaned = line
          .replace(/^se\s+restablece\s*:?\s*/i, '')
          .replace(/^se\s+reinicia\s*:?\s*/i, '')
          .replace(/^resets?\s*:?\s*/i, '')
          .trim();
        return cleaned || line.trim();
      }
    }
    return null;
  }

  function parsePlanLabel(lines) {
    const idxStop = lines.findIndex((l) =>
      /^(uso\s+actual|current\s+usage|l[ií]mite\s+semanal|weekly\s+limit|obt[eé]n|upgrade|actualizar)/i.test(l)
    );
    const headerLines = lines.slice(0, idxStop > 0 ? idxStop : Math.min(lines.length, 6));
    const exactBadge = headerLines.find((l) => /^(PLUS|PRO|AI\s+PRO|ULTRA|AI\s+ULTRA|ADVANCED)$/i.test(l));
    if (exactBadge) return exactBadge.toUpperCase().replace(/^AI\s+/, '');
    const joined = headerLines.join(' | ');
    if (/\bAI\s+Ultra\b/i.test(joined) || /\bULTRA\b/.test(joined)) return 'ULTRA';
    if (/\bAI\s+Pro\b/i.test(joined) || /\bPRO\b/.test(joined)) return 'PRO';
    if (/\bADVANCED\b/i.test(joined)) return 'ADVANCED';
    if (/\bPLUS\b/.test(joined)) return 'PLUS';
    return null;
  }

  function parseOfficialUsageFromDom() {
    if (!isUsagePage() || !document.body) return null;

    const rawText = document.body.innerText || '';
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    if (lines.length === 0) return null;

    const idxCurrent = lines.findIndex((l) => /^(uso\s+actual|current\s+usage)\b/i.test(l));
    const idxWeekly = lines.findIndex((l) => /^(l[ií]mite\s+semanal|weekly\s+limit)\b/i.test(l));

    if (idxCurrent === -1 && idxWeekly === -1) {
      return null;
    }

    const currentSliceEnd =
      idxWeekly !== -1 && idxWeekly > idxCurrent
        ? idxWeekly
        : Math.min(lines.length, idxCurrent + 6);
    const currentLines = idxCurrent !== -1 ? lines.slice(idxCurrent, currentSliceEnd) : [];

    let weeklyLines = [];
    if (idxWeekly !== -1) {
      let weeklySliceEnd = Math.min(lines.length, idxWeekly + 6);
      for (let i = idxWeekly + 1; i < weeklySliceEnd; i += 1) {
        if (/^(obt[eé]n|get\s+\d|actualizar|upgrade|m[aá]s\s+informaci[oó]n)/i.test(lines[i])) {
          weeklySliceEnd = i;
          break;
        }
      }
      weeklyLines = lines.slice(idxWeekly, weeklySliceEnd);
    }

    const currentPct = parsePercentageFromLines(currentLines);
    const weeklyPct = parsePercentageFromLines(weeklyLines);

    if (!currentPct && !weeklyPct) return null;

    return {
      source: 'gemini-usage-page',
      plan: parsePlanLabel(lines),
      fiveHourPercent: currentPct ? currentPct.remainingPct : null,
      fiveHourUsedPercent: currentPct ? currentPct.usedPct : null,
      fiveHourResetText: parseResetLine(currentLines),
      sevenDayPercent: weeklyPct ? weeklyPct.remainingPct : null,
      sevenDayUsedPercent: weeklyPct ? weeklyPct.usedPct : null,
      sevenDayResetText: parseResetLine(weeklyLines),
      fetchedAt: new Date().toISOString(),
    };
  }

  function scanAndSendOfficialUsage(force = false) {
    if (!isUsagePage()) return;
    const parsed = parseOfficialUsageFromDom();
    if (!parsed) return;

    const sig = JSON.stringify({
      p5: parsed.fiveHourPercent,
      p7: parsed.sevenDayPercent,
      r5: parsed.fiveHourResetText,
      r7: parsed.sevenDayResetText,
      plan: parsed.plan,
    });

    if (!force && sig === lastOfficialSignature) return;
    lastOfficialSignature = sig;

    chrome.runtime.sendMessage({
      type: 'OFFICIAL_USAGE',
      snapshot: parsed,
    });
  }

  function scheduleUsageScan(force = false) {
    if (!isUsagePage()) return;
    window.clearTimeout(usageScanTimer);
    usageScanTimer = window.setTimeout(() => scanAndSendOfficialUsage(force), 350);
  }

  function readComposerText() {
    const candidates = [
      'rich-textarea [contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
      'textarea',
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const value = el.tagName === 'TEXTAREA' ? el.value : el.innerText;
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }
    return '';
  }

  function isSendButton(target) {
    if (!(target instanceof Element)) return false;
    const btn = target.closest('button');
    if (!btn || btn.disabled) return false;
    const label = [
      btn.getAttribute('aria-label') || '',
      btn.getAttribute('title') || '',
      btn.getAttribute('data-tooltip') || '',
      btn.textContent || '',
    ]
      .join(' ')
      .toLowerCase();

    return (
      label.includes('send') ||
      label.includes('enviar') ||
      label.includes('run') ||
      label.includes('ejecutar')
    );
  }

  function recordPrompt(rawText) {
    const now = Date.now();
    if (now - lastRecordedAt < MIN_INTERVAL_MS) return;
    lastRecordedAt = now;

    const chars = rawText.length;
    const estimatedTokens = Math.max(10, Math.ceil(chars / 4));

    chrome.runtime.sendMessage({
      type: 'RECORD_EVENT',
      event: {
        timestamp: new Date(now).toISOString(),
        requests: 1,
        tokens: estimatedTokens,
        source: detectSource(),
      },
    });
  }

  document.addEventListener(
    'click',
    (ev) => {
      if (!isSendButton(ev.target)) return;
      const text = readComposerText();
      if (text.length > 0) {
        recordPrompt(text);
      }
    },
    true
  );

  document.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return;
      const target = ev.target;
      if (!(target instanceof Element)) return;
      const isComposer =
        target.matches('textarea') ||
        target.matches('[contenteditable="true"]') ||
        Boolean(target.closest('[contenteditable="true"]'));
      if (!isComposer) return;

      if (location.hostname.includes('aistudio.google.com') && !(ev.ctrlKey || ev.metaKey)) {
        return;
      }

      const text = readComposerText();
      if (text.length > 0) {
        recordPrompt(text);
      }
    },
    true
  );

  // Detect dynamic hydration and SPA navigation to/from /usage
  const observer = new MutationObserver(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      lastOfficialSignature = '';
      if (isUsagePage()) {
        scheduleUsageScan(true);
      }
      return;
    }
    if (isUsagePage()) {
      scheduleUsageScan(false);
    }
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  // Initial scan + periodic sync while /usage is open
  scheduleUsageScan(true);
  window.setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      lastOfficialSignature = '';
    }
    if (isUsagePage()) {
      scanAndSendOfficialUsage(true);
    }
  }, USAGE_SCAN_INTERVAL_MS);

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'SCAN_USAGE_NOW') {
      const parsed = parseOfficialUsageFromDom();
      if (parsed) {
        lastOfficialSignature = '';
        chrome.runtime.sendMessage({ type: 'OFFICIAL_USAGE', snapshot: parsed });
        sendResponse({ ok: true, snapshot: parsed });
      } else {
        sendResponse({ ok: false });
      }
      return true;
    }
    return false;
  });
})();
