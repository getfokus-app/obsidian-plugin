import { describe, expect, it } from 'vitest';

import { connectionState, once } from '@/sync/connection';

const status = {
  connected: true,
  sourceId: 's1',
  syncTags: false,
  vaults: [{ vaultId: 'v1', folderMappings: { Work: 'b1' } }],
};

describe('what Fokus says about this vault', () => {
  it('follows the folder buckets and the tags switch while running (#219)', () => {
    expect(connectionState(status, 'v1')).toEqual({
      folderMappings: { Work: 'b1' },
      syncTags: false,
    });
  });

  it('knows it was disconnected (#218)', () => {
    expect(connectionState({ ...status, connected: false, vaults: [] }, 'v1')).toBeNull();
    expect(connectionState(status, 'another-vault')).toBeNull();
  });

  it('announces a refused token once, until it works again (#219)', () => {
    let said = 0;
    const announce = once(() => said++);
    announce.fire();
    announce.fire();
    expect(said).toBe(1);
    announce.reset();
    announce.fire();
    expect(said).toBe(2);
  });
});
