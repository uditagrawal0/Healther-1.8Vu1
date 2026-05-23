export function planRetries({ verifier, maxRetries = 2 } = {}) {
  const cards = (verifier?.retryCards || []).slice(0, maxRetries);
  return {
    attempted: false,
    planned: cards.map((card) => ({
      card,
      reason: [
        ...(verifier?.warnings || []).filter((w) => w.card === card).map((w) => w.message),
        ...(verifier?.missing || []).filter((m) => m.card === card).map((m) => m.reason),
      ].filter(Boolean).join(' | ') || 'Verifier marked card as weak.',
    })),
    cap: maxRetries,
  };
}
