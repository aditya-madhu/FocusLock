import { defaults, MAX_MINUTES, MINUTE, session, stateSchema, type State } from './schema';

const PRIMARY = 'focuslock';
const MIRROR = 'focuslockMirror';
const QUARANTINE = 'focuslockQuarantine';

export interface LocalStore {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
}

export function migrate(value: unknown) {
  // Add explicit version-to-version transforms here before extending the schema.
  return stateSchema.safeParse(value);
}

const MAX_HISTORY_SIZE = 500_000;
const QUARANTINE_SIZE = 1_000_000;

function boundedHistory(state: State) {
  const retained: State['history'] = [];
  let length = 0;
  for (const item of [...state.history].reverse()) {
    length += new TextEncoder().encode(JSON.stringify(item)).length;
    if (length > MAX_HISTORY_SIZE) break;
    retained.push(item);
  }
  state.history = retained.reverse();
}

export class Repository {
  constructor(private readonly local: LocalStore) {}

  async save(state: State) {
    boundedHistory(state);
    const snapshot = stateSchema.parse(state);
    await this.local.set({ [PRIMARY]: snapshot, [MIRROR]: snapshot });
  }

  async load(wall: number, hasRules: boolean): Promise<State> {
    const saved = await this.local.get([PRIMARY, MIRROR]);
    const primary = migrate(saved[PRIMARY]);
    const mirror = migrate(saved[MIRROR]);
    if (primary.success && mirror.success && JSON.stringify(primary.data) === JSON.stringify(mirror.data)) {
      return primary.data;
    }
    const valid = [primary, mirror].flatMap(item => item.success ? [item.data] : []);
    if (valid.length === 0 && !hasRules && saved[PRIMARY] === undefined && saved[MIRROR] === undefined) {
      return defaults();
    }
    const snapshots = [saved[PRIMARY], saved[MIRROR]];
    if (snapshots.some(item => typeof item === 'object' && item !== null &&
      'version' in item && typeof item.version === 'number' && item.version > 1)) {
      throw new Error('FocusLock data is from a newer version. Reinstall the matching or newer build.');
    }
    const source = valid[0] ?? defaults();
    for (const snapshot of snapshots) {
      if (typeof snapshot !== 'object' || snapshot === null || !('sessions' in snapshot) || !Array.isArray(snapshot.sessions)) continue;
      for (const raw of snapshot.sessions as unknown[]) {
        const parsed = session.safeParse(raw);
        if (!parsed.success || !parsed.data.strict) continue;
        const commitment = parsed.data;
        const position = source.sessions.findIndex(item => item.id === commitment.id);
        if (position === -1) source.sessions.push(commitment);
        else if (!source.sessions[position].strict || source.sessions[position].end < commitment.end) {
          source.sessions[position] = commitment;
        }
      }
    }
    // Keep a bounded copy of damaged input for developer-assisted recovery.
    const originals = JSON.stringify(snapshots);
    if (snapshots.some(item => item !== undefined)) {
      const recoveryCopy = originals.length <= QUARANTINE_SIZE ? snapshots : { truncated: true, prefix: originals.slice(0, QUARANTINE_SIZE / 4) };
      await this.local.set({ [QUARANTINE]: recoveryCopy }).catch(error => console.warn('FocusLock quarantine write failed:', error));
    }
    source.recovery = source.recovery ?? {
      deadline: wall + MAX_MINUTES * MINUTE,
      message: valid.length ? 'FocusLock repaired its storage mirror. Existing commitments were preserved where readable.' :
        'Both state copies were unreadable. Existing rules are being held temporarily while you recover the data.',
    };
    if (!valid.length && !hasRules) source.recovery.deadline = wall;
    if (!valid.length && hasRules) {
      source.recovery.holdRules = true;
      source.recovery.message = 'Both state copies were unreadable. Existing rules are held for up to seven days.';
    }
    await this.save(source);
    return source;
  }
}
