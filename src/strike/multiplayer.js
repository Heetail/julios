import { createClient } from '@supabase/supabase-js';

// Public browser credentials. The publishable key is designed for client-side use.
const supabase = createClient(
  'https://znfatgstxcrwwmnqmcfc.supabase.co',
  'sb_publishable_sh0BOR8C596dZ05mDCduNg_sFFCO04L',
  { realtime: { params: { eventsPerSecond: 30 } } }
);

const makeId = () => globalThis.crypto?.randomUUID?.() || `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const makeCode = () => Math.random().toString(36).slice(2, 8).toUpperCase();

let active = null;

export async function connectRoom({ code, name, isHost = !code, onState, onHit, onShot, onWorld, onStart, onPresence, onStatus }) {
  await leaveRoom();
  const roomCode = String(code || makeCode()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (roomCode.length < 4) throw new Error('Rumkoden måste innehålla minst fyra tecken.');

  const id = makeId();
  const channel = supabase.channel(`julistrike-room-${roomCode}`, {
    config: {
      broadcast: { self: false },
      presence: { key: id }
    }
  });

  channel
    .on('broadcast', { event: 'player_state' }, message => {
      const data = message?.payload ?? message;
      if (data?.id && data.id !== id) onState?.(data);
    })
    .on('broadcast', { event: 'player_hit' }, message => onHit?.(message?.payload ?? message))
    .on('broadcast', { event: 'player_shot' }, message => onShot?.(message?.payload ?? message))
    .on('broadcast', { event: 'world_state' }, message => onWorld?.(message?.payload ?? message))
    .on('broadcast', { event: 'match_start' }, () => onStart?.())
    .on('presence', { event: 'sync' }, () => {
      const players = Object.values(channel.presenceState()).flat();
      onPresence?.(players);
    });

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Anslutningen tog för lång tid. Kontrollera nätverket och försök igen.')), 12000);
    channel.subscribe(async status => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timeout);
        try {
          await channel.track({ id, name: String(name || 'Spelare').slice(0, 18), joinedAt: Date.now() });
          resolve();
        } catch (error) {
          clearTimeout(timeout);
          reject(error);
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        clearTimeout(timeout);
        reject(new Error(`Realtime-anslutningen misslyckades: ${status}`));
      }
    });
  });

  active = {
    code: roomCode,
    id,
    name,
    channel,
    async send(event, payload) {
      if (!active || active.channel !== channel) return;
      try {
        await channel.send({ type: 'broadcast', event, payload });
      } catch (error) {
        onStatus?.('Nätverksproblem. Försöker återansluta…');
      }
    }
  };

  onStatus?.('Ansluten till rum ' + roomCode);
  return {
    code: roomCode,
    id,
    name,
    isHost: Boolean(isHost),
    sendState: state => active?.send('player_state', { ...state, id, name }),
    sendWorld: world => active?.send('world_state', world),
    sendHit: hit => active?.send('player_hit', { ...hit, attackerId: id }),
    sendShot: shot => active?.send('player_shot', { ...shot, id }),
    start: () => active?.send('match_start', { at: Date.now() }),
    leave: leaveRoom
  };
}

export async function leaveRoom() {
  const previous = active;
  active = null;
  if (previous?.channel) {
    try { await supabase.removeChannel(previous.channel); } catch { /* channel already closed */ }
  }
}
