import topicsRaw from '../data/topics.de.json';

type TopicKey = keyof typeof topicsRaw;

type TopicDef = {
  de: string;
  ask: RegExp;
  named: RegExp;
};

const WORDS: Record<TopicKey, TopicDef> = {} as Record<TopicKey, TopicDef>;
for (const [k, v] of Object.entries(topicsRaw) as [TopicKey, { de: string; ask: string; named: string }][]) {
  WORDS[k] = {
    de: v.de,
    ask: new RegExp(v.ask, 'i'),
    named: new RegExp(v.named, 'i'),
  };
}

export type Challenge = { slot: string; text: string } | null;

export type Tracker = {
  onLearner(transcript: string): void;
  onNpc(transcript: string): void;
  note(): string | null;
  state(): { done: string[]; last: string | null; paid: boolean };
};

export function createTracker(topics: string[], register: string, challenge: Challenge = null): Tracker {
  let used = false, pend = false;
  const done = new Set<string>();
  let last: string | null = null, paid = false, target: string | null = null, tries = 0, unclear = false;

  const settle = () => { if (last && !unclear) done.add(last); };
  const open = () => topics.filter(t => !done.has(t) && t !== last);

  return {
    onLearner(t: string) {
      unclear = t.includes('?') || /wie bitte|nochmal|langsam|nicht verstanden/i.test(t);
      if (pend && !unclear) used = true;
      pend = false;
      if (!unclear) for (const x of topics) if (WORDS[x as TopicKey]?.named.test(t)) done.add(x);
    },
    onNpc(t: string) {
      const qs = t.split(/(?<=[.!?])\s+/).filter(s => s.includes('?')).join(' ');
      if (!qs) return;
      const hit = topics.filter(x => WORDS[x as TopicKey]?.ask.test(qs));
      const fresh = hit.find(x => !done.has(x) && x !== last);
      if (fresh) { settle(); last = fresh; tries = 0; }
      else if (!hit.length && /karte|\bbar\b|zahl/i.test(qs) && !open().length) { settle(); last = null; paid = true; }
      else if (!hit.length && last && WORDS[last as TopicKey]?.ask.test(t)) { tries = 0; }
      else if (!hit.length && target && ++tries >= 2) { settle(); last = target; tries = 0; }
    },
    note(): string | null {
      const K = (c: string) => `baue jetzt genau diese Komplikation ein (Beschreibung auf Englisch): ${c}. Stelle nur dazu eine Frage`;
      if (paid) {
        if (challenge?.slot === 'payment' && !used) {
          pend = true;
          return `[Regieanweisung, niemals vorlesen: Wenn dein Gegenüber gesagt hat, wie es zahlen möchte, ${K(challenge.text)}. Sprich dein Gegenüber mit „${register}" an.]`;
        }
        return null;
      }
      const o = open();
      target = o[0] ?? null;
      const hit = last && challenge?.slot === last && !used;
      pend = !!hit;
      const next = hit
        ? K(challenge!.text)
        : o.length
          ? `frage nach dem nächsten offenen Thema: ${WORDS[o[0] as TopicKey].de}`
          : `nenne den Preis und frage, wie dein Gegenüber zahlen möchte`;
      const later = o.length > 1
        ? ` Danach noch offen: ${o.slice(1).map(x => WORDS[x as TopicKey].de).join('; ')}.`
        : '';
      const stay = last
        ? `Du hast zuletzt nach „${WORDS[last as TopicKey].de}" gefragt. Fall 1: Dein Gegenüber stellt eine Rückfrage, hat dich nicht verstanden, oder das Gewünschte ist nicht da. Dann kläre das kurz und frage noch einmal nach „${WORDS[last as TopicKey].de}", nach nichts anderem. Fall 2: Dein Gegenüber hat geantwortet. Dann bestätige kurz und ${next}.`
        : `Offene Themen: ${o.map(x => WORDS[x as TopicKey].de).join('; ')}. Themen, die der Gast gerade selbst genannt hat (Beispiele: „groß" oder „klein" = Größe; „Hafermilch", „Soja" oder „Milch" = Milch; „heiß", „warm", „kalt" oder „Eis" = Temperatur; „hier" oder „mitnehmen" = hier oder zum Mitnehmen), gelten als vollständig geklärt – frage dazu NICHTS, auch keine Rückfrage oder Bestätigung. Bestätige kurz alles Genannte und frage dann nur nach dem ersten Thema, das noch offen ist.`;
      return `[Regieanweisung, niemals vorlesen: ${stay}${last && !hit ? later : ''} Stelle genau eine Frage. ${o.length ? 'Die Bestellung ist noch nicht fertig. ' : ''}Sprich dein Gegenüber mit „${register}" an.]`;
    },
    state: () => ({ done: [...done], last, paid }),
  };
}
