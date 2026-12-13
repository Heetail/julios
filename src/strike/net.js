// Spel med vänner via Supabase Realtime. Värden kör matchen, gästerna skickar vad de gör.
import { createClient } from '@supabase/supabase-js';

// Publika uppgifter som är gjorda för att ligga i appen.
const URL_ = 'https://znfatgstxcrwwmnqmcfc.supabase.co';
const KEY = 'sb_publishable_sh0BOR8C596dZ05mDCduNg_sFFCO04L';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => LETTERS[n % LETTERS.length]).join('');
let client = null;
const supabase = () => window.__testSupabase || (client ||= createClient(URL_, KEY, { realtime: { params: { eventsPerSecond: 40 } } }));

// En kanal per rum. Varje meddelande har avsändare och mottagare.
function connect(code, id, { onMessage, onPeers, onReady, onError }) {
  const channel = supabase().channel(`julistrike-v2-${code}`, { config: { broadcast: { self: false }, presence: { key: id } } });
  let closed = false;
  const timeout = setTimeout(() => fail('Anslutningen tog för lång tid. Kontrollera internet.'), 12000);
  function fail(message) { if (!closed) { close(); onError(message); } }
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    supabase().removeChannel(channel);
  }
  channel
    .on('broadcast', { event: 'm' }, ({ payload }) => {
      if (!closed && payload && (payload.to === id || payload.to === '*')) onMessage(payload.from, payload.data);
    })
    .on('presence', { event: 'sync' }, () => { if (!closed) onPeers(Object.keys(channel.presenceState())); })
    .subscribe(async status => {
      if (closed) return;
      if (status === 'SUBSCRIBED') {
        clearTimeout(timeout);
        await channel.track({ id });
        onReady();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') fail('Kunde inte ansluta till onlinetjänsten.');
    });
  return {
    send(to, data) { if (!closed) channel.send({ type: 'broadcast', event: 'm', payload: { from: id, to, data } }); },
    close
  };
}

export function host({ onJoin, onData, onLeave, onError }) {
  const code = makeCode();
  const guests = new Set();
  const link = connect(code, 'host', {
    onReady() {},
    onError,
    onMessage(from, data) { if (guests.has(from)) onData(from, data); },
    onPeers(ids) {
      for (const id of ids) if (id !== 'host' && !guests.has(id) && guests.size < 9) { guests.add(id); onJoin(id); }
      for (const id of guests) if (!ids.includes(id)) { guests.delete(id); onLeave(id); }
    }
  });
  return {
    code,
    get guests() { return guests.size; },
    send(id, data) { link.send(id, data); },
    broadcast(data) { if (guests.size) link.send('*', data); },
    close: link.close
  };
}

export function join(code, { onOpen, onData, onClose, onError }) {
  const id = `g-${makeCode()}`;
  let open = false, search = 0;
  const link = connect(code.trim().toUpperCase(), id, {
    onError,
    onReady() {
      search = setTimeout(() => { if (!open) { link.close(); onError('Hittar inget rum med den koden.'); } }, 6000);
    },
    onMessage(from, data) { if (from === 'host') onData(data); },
    onPeers(ids) {
      const hosted = ids.includes('host');
      if (hosted && !open) { open = true; clearTimeout(search); onOpen(); }
      else if (!hosted && open) { open = false; link.close(); onClose(); }
    }
  });
  return {
    send(data) { if (open) link.send('host', data); },
    close() { clearTimeout(search); link.close(); }
  };
}
